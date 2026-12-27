import { useEffect, useState, type ReactNode } from "react";
import StatCard from "../../components/StatCard";
import { getProfileSettings, type ProfileSettings } from "../authentication/api";
import { getMonthlySummary, type MonthlySummary } from "../finances/api";
import { getInvestmentPlan, type InvestmentPlan } from "../investments/api";
import { getPortfolioSummary, type PortfolioSummary } from "../investments/activityApi";
import { currentYearMonth, formatCurrency, formatPercent } from "../../shared/format";

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h2 className="font-mono text-xs tracking-[0.15em] text-muted uppercase mb-3">
      {children}
    </h2>
  );
}

export default function DashboardScreen() {
  const [settings, setSettings] = useState<ProfileSettings | null>(null);
  const [summary, setSummary] = useState<MonthlySummary | null>(null);
  const [plan, setPlan] = useState<InvestmentPlan | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const { year, month } = currentYearMonth();
    Promise.all([
      getProfileSettings(),
      getMonthlySummary(year, month),
      getInvestmentPlan(),
      getPortfolioSummary(year, month),
    ])
      .then(([s, m, p, pf]) => {
        setSettings(s);
        setSummary(m);
        setPlan(p);
        setPortfolio(pf);
      })
      .catch((e) => setError(String(e)));
  }, []);

  if (error) {
    return <div className="p-8 text-sm text-loss">Could not load overview: {error}</div>;
  }

  if (!settings || !summary || !portfolio) {
    return null;
  }

  const money = (amount: number) =>
    formatCurrency(amount, settings.baseCurrency, settings.locale);
  const signTone = (n: number): "profit" | "loss" | "muted" =>
    n > 0 ? "profit" : n < 0 ? "loss" : "muted";

  // Savings rate = share of this month's income that was not spent.
  const savingsRate =
    summary.income > 0 ? (summary.available / summary.income) * 100 : null;

  return (
    <div className="p-8 space-y-10 overflow-y-auto h-full">
      <div>
        <h1 className="font-display text-2xl font-semibold text-foreground mb-1">Overview</h1>
        <p className="text-sm text-muted">How am I doing?</p>
      </div>

      <section>
        <SectionLabel>Month overview</SectionLabel>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          <StatCard label="Income" value={money(summary.income)} tone="profit" />
          <StatCard label="Expenses" value={money(summary.expenses)} tone="loss" />
          <StatCard
            label="Available money"
            value={money(summary.available)}
            tone={summary.available < 0 ? "loss" : "default"}
          />
          <StatCard
            label="Savings"
            value={savingsRate === null ? "—" : `${savingsRate.toFixed(1)}%`}
            tone={
              savingsRate === null ? "muted" : savingsRate < 0 ? "loss" : "profit"
            }
            hint={savingsRate === null ? "No income recorded this month" : "of this month's income"}
          />
          <StatCard
            label="Investment contribution"
            value={money(portfolio.monthDeposits)}
            hint={plan ? `Planned: ${money(plan.monthlyContribution)}` : "No investment plan yet"}
          />
        </div>
      </section>

      <section>
        <SectionLabel>Portfolio</SectionLabel>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          <StatCard label="Current value" value={money(portfolio.portfolioValue)} />
          <StatCard label="Invested capital" value={money(portfolio.capitalInvested)} />
          <StatCard
            label="Profit / Loss"
            value={money(portfolio.realizedProfit)}
            tone={signTone(portfolio.realizedProfit)}
            hint="Realized from sales"
          />
          <StatCard
            label="ROI"
            value={
              portfolio.roiPercent === null
                ? "—"
                : formatPercent(portfolio.roiPercent, settings.locale)
            }
            tone={portfolio.roiPercent === null ? "muted" : signTone(portfolio.roiPercent)}
          />
          <StatCard
            label="Monthly growth"
            value="—"
            tone="muted"
            hint="Needs historical data"
          />
        </div>
      </section>

      <section>
        <SectionLabel>Plan</SectionLabel>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <StatCard
            label="Monthly target"
            value={plan ? money(plan.monthlyContribution) : "—"}
            hint={plan ? "Planned monthly contribution" : "No investment plan yet"}
            tone={plan ? "default" : "muted"}
          />
          <StatCard
            label="Investment goal"
            value={plan ? money(plan.goalAmount) : "—"}
            hint={plan ? undefined : "No goal set yet"}
            tone={plan ? "default" : "muted"}
          />
          <StatCard label="Current alignment" value="—" hint="Not enough historical data yet" tone="muted" />
        </div>
      </section>
    </div>
  );
}