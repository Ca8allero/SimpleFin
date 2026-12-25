import { useState, type FormEvent } from "react";
import { saveInvestmentPlan, type InvestmentPlan } from "./api";

interface InvestmentPlanFormProps {
  currencyCode: string;
  initial: InvestmentPlan | null;
  onSaved: () => void;
}

function Field({
  label,
  hint,
  value,
  onChange,
  step = "0.01",
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  step?: string;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-muted mb-1.5">{label}</label>
      <input
        type="number"
        step={step}
        min="0"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-surface border border-border rounded-lg px-3 py-2 text-sm font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-brand"
      />
      <p className="text-xs text-muted mt-1">{hint}</p>
    </div>
  );
}

export default function InvestmentPlanForm({
  currencyCode,
  initial,
  onSaved,
}: InvestmentPlanFormProps) {
  const [initialInvestment, setInitialInvestment] = useState(
    initial ? String(initial.initialInvestment) : "0",
  );
  const [monthlyContribution, setMonthlyContribution] = useState(
    initial ? String(initial.monthlyContribution) : "",
  );
  const [growth, setGrowth] = useState(
    initial ? String(initial.expectedMonthlyGrowthPercent) : "",
  );
  const [goal, setGoal] = useState(initial ? String(initial.goalAmount) : "");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);

    const parsed = {
      initialInvestment: Number(initialInvestment),
      monthlyContribution: Number(monthlyContribution),
      expectedMonthlyGrowthPercent: Number(growth),
      goalAmount: Number(goal),
    };

    if (
      initialInvestment === "" ||
      monthlyContribution === "" ||
      growth === "" ||
      goal === "" ||
      Object.values(parsed).some((n) => Number.isNaN(n) || n < 0)
    ) {
      setError("Fill in every field with a number of 0 or more.");
      return;
    }
    if (parsed.goalAmount <= 0) {
      setError("Your goal must be greater than 0.");
      return;
    }

    setSubmitting(true);
    try {
      await saveInvestmentPlan(parsed);
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(String(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-card border border-border rounded-xl p-5 space-y-4 max-w-xl"
    >
      <h2 className="font-display text-lg font-semibold text-foreground">
        {initial ? "Edit your plan" : "Create your investment plan"}
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Field
          label={`Initial investment (${currencyCode})`}
          hint="What you plan to start with. Can be 0."
          value={initialInvestment}
          onChange={setInitialInvestment}
        />
        <Field
          label={`Monthly contribution (${currencyCode})`}
          hint="What you expect to add each month."
          value={monthlyContribution}
          onChange={setMonthlyContribution}
        />
        <Field
          label="Expected monthly growth (%)"
          hint="Your target, e.g. 3 for 3% per month."
          value={growth}
          onChange={setGrowth}
          step="0.1"
        />
        <Field
          label={`Financial goal (${currencyCode})`}
          hint="The portfolio value you want to reach."
          value={goal}
          onChange={setGoal}
        />
      </div>

      <p className="text-xs text-warning bg-warning/10 border border-warning/20 rounded-lg px-3 py-2">
        The growth target is your own goal. It is not a guarantee or a market prediction.
      </p>

      {error && (
        <p className="text-xs text-loss bg-loss/10 border border-loss/20 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
      {saved && !error && (
        <p className="text-xs text-profit bg-profit/10 border border-profit/20 rounded-lg px-3 py-2">
          Plan saved.
        </p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="w-full bg-brand text-white text-sm font-medium rounded-lg py-2.5 hover:opacity-90 transition-opacity disabled:opacity-50"
      >
        {submitting ? "Saving..." : initial ? "Update plan" : "Save plan"}
      </button>
    </form>
  );
}