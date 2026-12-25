import { useEffect, useState, type ReactNode } from "react";
import StatCard from "../../components/StatCard";
import { getProfileSettings, type ProfileSettings } from "../authentication/api";
import { getMonthlySummary, type MonthlySummary } from "../finances/api";
import { currentYearMonth, formatCurrency } from "../../shared/format";
import { getInvestmentPlan, type InvestmentPlan } from "../investments/api";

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
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<InvestmentPlan | null>(null);

  useEffect(() => {
    const { year, month } = currentYearMonth();
      Promise.all([getProfileSettings(), getMonthlySummary(year, month), getInvestmentPlan()])
      .then(([s, m, p]) => {
        setSettings(s);
        setSummary(m);
        setPlan(p);
      })
      .catch((e) => setError(String(e)));
  }, []);

  if (error) {
    return <div className="p-8 text-sm text-loss">Could not load overview: {error}</div>;
  }

  if (!settings || !summary) {
    return null;
  }

  const money = (amount: number) =>
    formatCurrency(amount, settings.baseCurrency, settings.locale);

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
            value={money(0)}
            tone="muted"
            hint="Investments module pending"
          />
        </div>
      </section>

      <section>
        <SectionLabel>Portfolio</SectionLabel>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          <StatCard label="Current value" value={money(0)} tone="muted" />
          <StatCard label="Invested capital" value={money(0)} tone="muted" />
          <StatCard label="Profit / Loss" value={money(0)} tone="muted" />
          <StatCard label="ROI" value="—" tone="muted" />
          <StatCard label="Monthly growth" value="—" tone="muted" />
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
          /><StatCard label="Current alignment" value="—" hint="Not enough historical data yet" tone="muted" />
        </div>
      </section>
    </div>
  );
}