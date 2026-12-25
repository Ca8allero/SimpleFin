import { useCallback, useEffect, useState } from "react";
import StatCard from "../../components/StatCard";
import { getProfileSettings, type ProfileSettings } from "../authentication/api";
import { formatCurrency } from "../../shared/format";
import { getInvestmentPlan, type InvestmentPlan } from "./api";
import InvestmentPlanForm from "./InvestmentPlanForm";

export default function InvestmentsScreen() {
  const [settings, setSettings] = useState<ProfileSettings | null>(null);
  const [plan, setPlan] = useState<InvestmentPlan | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    getInvestmentPlan().then(setPlan).catch((e) => setError(String(e)));
  }, []);

  useEffect(() => {
    Promise.all([getProfileSettings(), getInvestmentPlan()])
      .then(([s, p]) => {
        setSettings(s);
        setPlan(p);
        setLoaded(true);
      })
      .catch((e) => setError(String(e)));
  }, []);

  if (error) {
    return <div className="p-8 text-sm text-loss">Could not load investments: {error}</div>;
  }
  if (!loaded || !settings) {
    return null;
  }

  const money = (n: number) => formatCurrency(n, settings.baseCurrency, settings.locale);

  return (
    <div className="p-8 space-y-8 overflow-y-auto h-full">
      <div>
        <h1 className="font-display text-2xl font-semibold text-foreground mb-1">Investments</h1>
        <p className="text-sm text-muted">
          {plan ? "Your investment plan: what you intend to do." : "Start by defining how you plan to invest."}
        </p>
      </div>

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
        onSaved={reload}
      />
    </div>
  );
}