import { useCallback, useEffect, useState } from "react";
import StatCard from "../../components/StatCard";
import { getProfileSettings, type ProfileSettings } from "../authentication/api";
import { currentYearMonth, formatCurrency, formatPercent } from "../../shared/format";
import { getInvestmentPlan, type InvestmentPlan } from "./api";
import {
  getPortfolioSummary,
  listAssets,
  listInvestmentTransactions,
  type Asset,
  type InvestmentTransactionRow,
  type PortfolioSummary,
} from "./activityApi";
import InvestmentPlanForm from "./InvestmentPlanForm";
import ActivityPanel from "./ActivityPanel";
import ActivityHistory from "./ActivityHistory";

type Tab = "portfolio" | "plan";

export default function InvestmentsScreen() {
  const [settings, setSettings] = useState<ProfileSettings | null>(null);
  const [plan, setPlan] = useState<InvestmentPlan | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [transactions, setTransactions] = useState<InvestmentTransactionRow[]>([]);
  const [summary, setSummary] = useState<PortfolioSummary | null>(null);
  const [tab, setTab] = useState<Tab>("portfolio");
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reloadPlan = useCallback(() => {
    getInvestmentPlan()
      .then(setPlan)
      .catch((e) => setError(String(e)));
  }, []);

  const reloadActivity = useCallback(() => {
    const { year, month } = currentYearMonth();
    Promise.all([listAssets(), listInvestmentTransactions(), getPortfolioSummary(year, month)])
      .then(([a, t, s]) => {
        setAssets(a);
        setTransactions(t);
        setSummary(s);
      })
      .catch((e) => setError(String(e)));
  }, []);

  useEffect(() => {
    const { year, month } = currentYearMonth();
    Promise.all([
      getProfileSettings(),
      getInvestmentPlan(),
      listAssets(),
      listInvestmentTransactions(),
      getPortfolioSummary(year, month),
    ])
      .then(([s, p, a, t, sum]) => {
        setSettings(s);
        setPlan(p);
        setAssets(a);
        setTransactions(t);
        setSummary(sum);
        if (p === null) {
          setTab("plan");
        }
        setLoaded(true);
      })
      .catch((e) => setError(String(e)));
  }, []);

  if (error) {
    return <div className="p-8 text-sm text-loss">Could not load investments: {error}</div>;
  }
  if (!loaded || !settings || !summary) {
    return null;
  }

  const money = (n: number) => formatCurrency(n, settings.baseCurrency, settings.locale);
  const signTone = (n: number): "profit" | "loss" | "muted" =>
    n > 0 ? "profit" : n < 0 ? "loss" : "muted";

  return (
    <div className="p-8 space-y-8 overflow-y-auto h-full">
      <div>
        <h1 className="font-display text-2xl font-semibold text-foreground mb-1">Investments</h1>
        <p className="text-sm text-muted">
          {tab === "portfolio"
            ? "What you actually did: deposits, purchases and sales."
            : "Your plan: what you intend to do."}
        </p>
      </div>

      <div className="flex gap-2">
        {(
          [
            { id: "portfolio", label: "Portfolio" },
            { id: "plan", label: "Plan" },
          ] as { id: Tab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-colors ${
              tab === t.id ? "bg-brand/15 text-brand" : "text-muted hover:text-foreground hover:bg-card"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "portfolio" && (
        <>
          <section className="space-y-3">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              <StatCard
                label="Capital invested"
                value={money(summary.capitalInvested)}
                hint="Deposits minus withdrawals"
              />
              <StatCard
                label="Realized profit / loss"
                value={money(summary.realizedProfit)}
                tone={signTone(summary.realizedProfit)}
                hint="Only from sales"
              />
              <StatCard
                label="Portfolio value"
                value={money(summary.portfolioValue)}
                hint="Capital + realized result"
              />
              <StatCard
                label="ROI"
                value={
                  summary.roiPercent === null
                    ? "—"
                    : formatPercent(summary.roiPercent, settings.locale)
                }
                tone={summary.roiPercent === null ? "muted" : signTone(summary.roiPercent)}
                hint={summary.roiPercent === null ? "Needs capital invested" : "Realized result ÷ capital"}
              />
              <StatCard
                label="Deposited this month"
                value={money(summary.monthDeposits)}
                hint={plan ? `Planned: ${money(plan.monthlyContribution)}` : "No plan yet"}
              />
            </div>
            <p className="text-xs text-muted">
              Profit or loss only appears when you sell. Units you still hold are counted at what
              you paid for them, and money only moves when you register it yourself.
            </p>
          </section>

          <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-6 items-start">
            <ActivityPanel
              assets={assets}
              currencyCode={settings.baseCurrency}
              locale={settings.locale}
              onChanged={reloadActivity}
            />
            <ActivityHistory
              transactions={transactions}
              currencyCode={settings.baseCurrency}
              locale={settings.locale}
            />
          </div>
        </>
      )}

      {tab === "plan" && (
        <>
          {plan && (
            <section>
              <h2 className="font-mono text-xs tracking-[0.15em] text-muted uppercase mb-3">
                Investment plan
              </h2>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard label="Initial investment" value={money(plan.initialInvestment)} />
                <StatCard label="Monthly contribution" value={money(plan.monthlyContribution)} />
                <StatCard
                  label="Expected monthly growth"
                  value={`${plan.expectedMonthlyGrowthPercent}%`}
                  tone="muted"
                  hint="Your target, not a prediction"
                />
                <StatCard label="Financial goal" value={money(plan.goalAmount)} />
              </div>
            </section>
          )}

          <InvestmentPlanForm
            key={plan ? "has-plan" : "no-plan"}
            currencyCode={settings.baseCurrency}
            initial={plan}
            onSaved={reloadPlan}
          />
        </>
      )}
    </div>
  );
}