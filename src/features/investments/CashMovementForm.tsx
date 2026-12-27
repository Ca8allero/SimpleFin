import { useState, type FormEvent } from "react";
import { createCashMovement } from "./activityApi";
import { todayIsoDate } from "../../shared/format";
import {
  inputClass,
  monoInputClass,
  labelClass,
  primaryButtonClass,
  errorClass,
} from "./formStyles";

interface CashMovementFormProps {
  kind: "DEPOSIT" | "WITHDRAWAL";
  currencyCode: string;
  onCreated: () => void;
}

export default function CashMovementForm({ kind, currencyCode, onCreated }: CashMovementFormProps) {
  const [amount, setAmount] = useState("");
  const [occurredOn, setOccurredOn] = useState(todayIsoDate());
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isDeposit = kind === "DEPOSIT";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const parsed = Number(amount);
    if (amount === "" || Number.isNaN(parsed) || parsed <= 0) {
      setError("Enter an amount greater than 0.");
      return;
    }

    setSubmitting(true);
    try {
      await createCashMovement({ kind, amount: parsed, occurredOn, notes });
      setAmount("");
      setNotes("");
      onCreated();
    } catch (err) {
      setError(String(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-xs text-muted">
        {isDeposit
          ? "Money you put into your investment portfolio. It counts as invested capital, never as profit."
          : "Money you take out of your investment portfolio."}
      </p>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>Amount ({currencyCode})</label>
          <input
            type="number"
            step="any"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={monoInputClass}
            placeholder="0.00"
          />
        </div>
        <div>
          <label className={labelClass}>Date</label>
          <input
            type="date"
            value={occurredOn}
            onChange={(e) => setOccurredOn(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>

      <div>
        <label className={labelClass}>Note (optional)</label>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className={inputClass}
        />
      </div>

      {error && <p className={errorClass}>{error}</p>}

      <button type="submit" disabled={submitting} className={primaryButtonClass}>
        {submitting ? "Saving..." : isDeposit ? "Register deposit" : "Register withdrawal"}
      </button>
    </form>
  );
}