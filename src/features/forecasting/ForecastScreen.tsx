import { useEffect, useState, type ReactNode } from "react";
import StatCard from "../../components/StatCard";
import LineChart, { type ChartSeries } from "../../charts/LineChart";
import { CHART_COLORS } from "../../charts/chartTheme";
import { getProfileSettings, type ProfileSettings } from "../authentication/api";
import { getInvestmentPlan, type InvestmentPlan } from "../investments/api";
import { inputClass, labelClass } from "../investments/formStyles";
import { currentYearMonth, formatCurrency, formatPercent } from "../../shared/format";
import { getPortfolioHistory, type PortfolioHistory } from "./api";
import {
  HORIZON_PRESETS,
  MAX_CUSTOM_MONTHS,
  MIN_HISTORY_MONTHS,
  MIN_SALES,
  STANDING_LABEL,
  classifyRatio,
  fitTrend,
  horizonLabel,
  monthIndex,
  monthKey,
  projectTrend,
  tableMilestones,
  targetSeries,
  type Standing,
} from "./calc";

const GROWTH_PRESETS = [1.5, 3, 5];

const STANDING_TEXT_CLASS: Record<Standing, string> = {
  above: "text-profit",
  on: "text-profit",
  "slightly-below": "text-warning",
  below: "text-loss",
};

const round2 = (n: number) => Math.round(n * 100) / 100;

function chipClass(active: boolean): string {
  return `px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
    active
      ? "bg-brand/15 text-brand border-brand/30"
      : "bg-surface text-muted border-border hover:text-foreground"
  }`;
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h2 className="font-mono text-xs tracking-[0.15em] text-muted uppercase mb-3">{children}</h2>
  );
}

export default function ForecastScreen() {
  const [settings, setSettings] = useState<ProfileSettings | null>(null);
  const [plan, setPlan] = useState<InvestmentPlan | null>(null);
  const [history, setHistory] = useState<PortfolioHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [horizon, setHorizon] = useState(24);
  const [customMode, setCustomMode] = useState(false);
  const [customInput, setCustomInput] = useState("");
  /** null = use the growth saved in the plan */
  const [growthInput, setGrowthInput] = useState<string | null>(null);

  useEffect(() => {
    const { year, month } = currentYearMonth();
    Promise.all([getProfileSettings(), getInvestmentPlan(), getPortfolioHistory(year, month)])
      .then(([s, p, h]) => {
        setSettings(s);
        setPlan(p);
        setHistory(h);
      })
      .catch((e) => setError(String(e)));
  }, []);

  function handleCustomChange(value: string) {
    setCustomInput(value);
    const n = Number(value);
    if (value.trim() !== "" && Number.isInteger(n) && n >= 1 && n <= MAX_CUSTOM_MONTHS) {
      setHorizon(n);
    }
  }

  if (error) {
    return <div className="p-8 text-sm text-loss">Could not load forecast: {error}</div>;
  }
  if (!settings || !history) {
    return null;
  }

  const planStartedOn = history.planStartedOn;
  if (!plan || !planStartedOn) {
    return (
      <div className="p-8">
        <h1 className="font-display text-2xl font-semibold text-foreground mb-1">Forecast</h1>
        <div className="bg-card border border-border rounded-xl p-8 mt-6 max-w-xl">
          <p className="text-sm text-foreground mb-1">Create your investment plan first.</p>
          <p className="text-sm text-muted">
            The forecast compares your plan with what you actually do. Go to Investments, open the
            Plan tab and save your plan.
          </p>
        </div>
      </div>
    );
  }

  const money = (n: number) => formatCurrency(n, settings.baseCurrency, settings.locale);
  const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${money(Math.abs(n))}`;
  const decimal = (n: number) =>
    new Intl.NumberFormat(settings.locale, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(n);
  const compact = new Intl.NumberFormat(settings.locale, {
    notation: "compact",
    maximumFractionDigits: 1,
  });

  // ── Scenario: only the target growth can change ────────
  const planGrowth = plan.expectedMonthlyGrowthPercent;
  const parsedGrowth = growthInput === null ? planGrowth : Number(growthInput);
  const growthValid =
    growthInput === null ||
    (growthInput.trim() !== "" &&
      Number.isFinite(parsedGrowth) &&
      parsedGrowth >= 0 &&
      parsedGrowth <= 100);
  const growth = growthValid ? parsedGrowth : planGrowth;

  // ── Timeline ───────────────────────────────────────────
  const { year, month } = currentYearMonth();
  const nowIdx = year * 12 + (month - 1);
  const planStartIdx = Math.min(monthIndex(planStartedOn.slice(0, 7)), nowIdx);
  const elapsed = nowIdx - planStartIdx;

  // ── Target and historical trend ────────────────────────
  const target = targetSeries(
    plan.initialInvestment,
    plan.monthlyContribution,
    growth,
    elapsed + horizon,
  );
  const targetNow = target[elapsed];
  const targetAt = (h: number) => target[elapsed + h];

  const months = history.months;
  const actualNow = months.length > 0 ? months[months.length - 1].portfolioValueEnd : 0;
  const fit = fitTrend(months);
  const trend =
    fit.status === "ok"
      ? projectTrend(actualNow, fit.monthlyRate, fit.averageContribution, horizon)
      : null;

  // ── Chart data ─────────────────────────────────────────
  const firstHistoryIdx = months.length > 0 ? monthIndex(months[0].month) : planStartIdx;
  const axisStart = Math.min(planStartIdx, firstHistoryIdx);
  const axisEnd = nowIdx + horizon;
  const actualByIdx = new Map(months.map((m) => [monthIndex(m.month), m.portfolioValueEnd]));

  const categories: string[] = [];
  const targetData: (number | null)[] = [];
  const actualData: (number | null)[] = [];
  const trendData: (number | null)[] = [];
  for (let idx = axisStart; idx <= axisEnd; idx++) {
    categories.push(monthKey(idx));
    targetData.push(idx >= planStartIdx ? round2(target[idx - planStartIdx]) : null);
    const actual = actualByIdx.get(idx);
    actualData.push(actual === undefined ? null : round2(actual));
    trendData.push(trend && idx >= nowIdx ? round2(trend[idx - nowIdx]) : null);
  }

  const series: ChartSeries[] = [
    { name: "Target (plan)", color: CHART_COLORS.brand, data: targetData },
    { name: "Actual", color: CHART_COLORS.info, data: actualData, width: 3 },
  ];
  if (trend) {
    series.push({
      name: "Historical trend",
      color: CHART_COLORS.forecast,
      data: trendData,
      dashed: true,
    });
  }

  // ── Table rows ─────────────────────────────────────────
  const rows = [0, ...tableMilestones(horizon)].map((h) => {
    const t = targetAt(h);
    const r = trend ? trend[h] : null;
    const diff = r === null ? null : r - t;
    const pct = diff === null || t === 0 ? null : (diff / Math.abs(t)) * 100;
    return { h, t, r, diff, pct };
  });

  // ── Performance vs plan and alignment ──────────────────
  const observedPct = fit.status === "ok" ? fit.monthlyRate * 100 : null;
  const diffPp = observedPct === null ? null : observedPct - growth;
  const perfStanding: Standing | null =
    observedPct === null
      ? null
      : growth > 0
        ? classifyRatio(observedPct / growth)
        : observedPct >= 0
          ? "above"
          : "below";

  const targetAtHorizon = targetAt(horizon);
  const trendAtHorizon = trend ? trend[horizon] : null;
  const ratio =
    trendAtHorizon !== null && targetAtHorizon > 0 ? trendAtHorizon / targetAtHorizon : null;
  const alignStanding = ratio === null ? null : classifyRatio(ratio);

  const todayDiff = actualNow - targetNow;
  const todayPct = targetNow !== 0 ? (todayDiff / Math.abs(targetNow)) * 100 : null;

  // ── Plain-language insights (§33, deterministic) ───────
  const insights: string[] = [];
  if (fit.status === "ok" && trendAtHorizon !== null && diffPp !== null) {
    const gap = trendAtHorizon - targetAtHorizon;
    insights.push(
      `Based on your current trend, your portfolio could be around ${money(trendAtHorizon)} in ${horizonLabel(horizon)}: ${money(Math.abs(gap))} ${gap >= 0 ? "above" : "below"} your target of ${money(targetAtHorizon)}.`,
    );
    insights.push(
      `Your observed monthly growth is ${decimal(Math.abs(diffPp))} percentage points ${diffPp >= 0 ? "above" : "below"} your target.`,
    );
    const contribGap = fit.averageContribution - plan.monthlyContribution;
    insights.push(
      Math.abs(contribGap) < 0.005
        ? "Your average monthly contribution matches your planned contribution."
        : `Your average monthly contribution is ${money(Math.abs(contribGap))} ${contribGap >= 0 ? "above" : "below"} your planned contribution.`,
    );
  }

  const customInvalid =
    customMode &&
    !(
      customInput.trim() !== "" &&
      Number.isInteger(Number(customInput)) &&
      Number(customInput) >= 1 &&
      Number(customInput) <= MAX_CUSTOM_MONTHS
    );

  return (
    <div className="p-8 space-y-8 overflow-y-auto h-full">
      <div>
        <h1 className="font-display text-2xl font-semibold text-foreground mb-1">Forecast</h1>
        <p className="text-sm text-muted">
          What I planned, what I did, and where my current behavior may take me.
        </p>
      </div>

      {/* Controls */}
      <section className="bg-card border border-border rounded-xl p-5 space-y-5">
        <div>
          <p className={labelClass}>Projection horizon</p>
          <div className="flex flex-wrap items-center gap-2">
            {HORIZON_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={chipClass(!customMode && horizon === p.months)}
                onClick={() => {
                  setCustomMode(false);
                  setHorizon(p.months);
                }}
              >
                {p.id}
              </button>
            ))}
            <button
              type="button"
              className={chipClass(customMode)}
              onClick={() => {
                setCustomMode(true);
                setCustomInput(String(horizon));
              }}
            >
              Custom
            </button>
            {customMode && (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="1"
                  max={MAX_CUSTOM_MONTHS}
                  step="1"
                  value={customInput}
                  onChange={(e) => handleCustomChange(e.target.value)}
                  className={`${inputClass} w-24 font-mono`}
                />
                <span className="text-xs text-muted">months</span>
              </div>
            )}
          </div>
          {customInvalid && (
            <p className="text-xs text-loss mt-2">
              Enter a whole number of months between 1 and {MAX_CUSTOM_MONTHS}.
            </p>
          )}
        </div>

        <div>
          <p className={labelClass}>Expected monthly growth (scenario)</p>
          <div className="flex flex-wrap items-center gap-2">
            {GROWTH_PRESETS.map((g) => (
              <button
                key={g}
                type="button"
                className={chipClass(growthValid && growth === g)}
                onClick={() => setGrowthInput(String(g))}
              >
                {formatPercent(g, settings.locale)}
              </button>
            ))}
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={growthInput ?? String(planGrowth)}
              onChange={(e) => setGrowthInput(e.target.value)}
              className={`${inputClass} w-24 font-mono`}
            />
            <span className="text-xs text-muted">% per month</span>
            {growthInput !== null && (
              <button
                type="button"
                onClick={() => setGrowthInput(null)}
                className="text-xs text-brand hover:underline"
              >
                Reset to plan ({formatPercent(planGrowth, settings.locale)})
              </button>
            )}
          </div>
          {!growthValid && (
            <p className="text-xs text-loss mt-2">Enter a growth between 0 and 100.</p>
          )}
          {growthInput !== null && growthValid && (
            <p className="text-xs text-muted mt-2">
              Scenario only. It changes the target line, not your plan and not your history.
            </p>
          )}
        </div>
      </section>

      {/* Today */}
      <section>
        <SectionLabel>Today</SectionLabel>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StatCard
            label="Your plan says you should have"
            value={money(targetNow)}
            hint="Since the day you saved your plan"
          />
          <StatCard
            label="Your portfolio"
            value={money(actualNow)}
            hint="Capital + realized result"
          />
          <StatCard
            label="Difference"
            value={signed(todayDiff)}
            tone={todayDiff > 0 ? "profit" : todayDiff < 0 ? "loss" : "muted"}
            hint={todayPct === null ? undefined : `${todayPct >= 0 ? "+" : "-"}${formatPercent(Math.abs(todayPct), settings.locale)} vs plan`}
          />
        </div>
      </section>

      {/* Chart */}
      <section>
        <SectionLabel>Plan vs reality</SectionLabel>
        <div className="bg-card border border-border rounded-xl p-5">
          <LineChart
            categories={categories}
            series={series}
            formatValue={money}
            formatAxis={(n) => compact.format(n)}
          />
        </div>
      </section>

      {fit.status === "insufficient" && (
        <section className="bg-card border border-border rounded-xl p-5">
          <p className="text-sm text-foreground mb-1">Not enough historical data yet.</p>
          <p className="text-sm text-muted mb-2">
            Keep tracking your investments to unlock historical projections.
          </p>
          <p className="text-xs text-muted font-mono">
            {Math.min(fit.observations, MIN_HISTORY_MONTHS)} of {MIN_HISTORY_MONTHS} months ·{" "}
            {Math.min(fit.salesCount, MIN_SALES)} of {MIN_SALES} sale
          </p>
        </section>
      )}

      {/* Performance and alignment */}
      <section>
        <SectionLabel>Performance vs plan</SectionLabel>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StatCard
            label="Target monthly growth"
            value={formatPercent(growth, settings.locale)}
            hint="Your goal, not a prediction"
          />
          <div className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted mb-1.5">Observed performance</p>
            <p className="font-mono text-xl font-medium text-foreground">
              {observedPct === null ? "—" : formatPercent(observedPct, settings.locale)}
            </p>
            {diffPp !== null && perfStanding !== null ? (
              <p className={`text-xs mt-1 ${STANDING_TEXT_CLASS[perfStanding]}`}>
                {diffPp >= 0 ? "+" : "-"}
                {decimal(Math.abs(diffPp))} pp · {STANDING_LABEL[perfStanding]}
              </p>
            ) : (
              <p className="text-xs text-muted mt-1">Needs more history</p>
            )}
          </div>
          <div className="bg-card border border-border rounded-xl p-4">
            <p className="text-xs text-muted mb-1.5">Target alignment</p>
            <p className="font-mono text-xl font-medium text-foreground">
              {ratio === null ? "—" : `${Math.max(0, Math.round(ratio * 100))}%`}
            </p>
            {alignStanding !== null ? (
              <p className={`text-xs mt-1 ${STANDING_TEXT_CLASS[alignStanding]}`}>
                {STANDING_LABEL[alignStanding]} · at {horizonLabel(horizon)}
              </p>
            ) : (
              <p className="text-xs text-muted mt-1">Needs more history</p>
            )}
          </div>
        </div>
      </section>

      {/* Table */}
      <section>
        <SectionLabel>Target vs trend</SectionLabel>
        <div className="bg-card border border-border rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-muted border-b border-border">
                <th className="text-left font-medium px-4 py-3">Period</th>
                <th className="text-right font-medium px-4 py-3">Target</th>
                <th className="text-right font-medium px-4 py-3">Trend (regression)</th>
                <th className="text-right font-medium px-4 py-3">Difference</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => (
                <tr key={row.h}>
                  <td className="px-4 py-3 text-foreground">
                    {row.h === 0 ? "Current" : horizonLabel(row.h)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-foreground">{money(row.t)}</td>
                  <td className="px-4 py-3 text-right font-mono text-foreground">
                    {row.r === null ? "—" : money(row.r)}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono ${
                      row.diff === null || row.diff === 0
                        ? "text-muted"
                        : row.diff > 0
                          ? "text-profit"
                          : "text-loss"
                    }`}
                  >
                    {row.diff === null
                      ? "—"
                      : `${signed(row.diff)}${
                          row.pct === null
                            ? ""
                            : ` (${row.pct >= 0 ? "+" : "-"}${formatPercent(Math.abs(row.pct), settings.locale)})`
                        }`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {insights.length > 0 && (
        <section>
          <SectionLabel>In plain words</SectionLabel>
          <div className="bg-card border border-border rounded-xl p-5 space-y-2">
            {insights.map((text) => (
              <p key={text} className="text-sm text-foreground">
                {text}
              </p>
            ))}
          </div>
        </section>
      )}

      <section className="text-xs text-muted space-y-1 pb-4">
        <p>Projections are estimates, not guarantees:</p>
        <ul className="list-disc pl-5 space-y-0.5">
          <li>They don't predict the market or know about future events.</li>
          <li>They are based on your plan's assumptions and on your own history.</li>
          <li>They are not financial advice.</li>
        </ul>
      </section>
    </div>
  );
}