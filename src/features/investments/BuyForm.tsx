import { useState, type FormEvent } from "react";
import { createBuy, type Asset } from "./activityApi";
import { formatCurrency, todayIsoDate } from "../../shared/format";
import {
  inputClass,
  monoInputClass,
  labelClass,
  primaryButtonClass,
  errorClass,
  noticeClass,
} from "./formStyles";

interface BuyFormProps {
  assets: Asset[];
  currencyCode: string;
  locale: string;
  onCreated: () => void;
}

export default function BuyForm({ assets, currencyCode, locale, onCreated }: BuyFormProps) {
  const [assetId, setAssetId] = useState<number | null>(assets[0]?.id ?? null);
  const [occurredOn, setOccurredOn] = useState(todayIsoDate());
  const [quantity, setQuantity] = useState("");
  const [price, setPrice] = useState("");
  const [fees, setFees] = useState("0");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (assets.length === 0) {
    return <p className={noticeClass}>Add an asset first (use the "New asset" tab).</p>;
  }

  const qtyN = Number(quantity) || 0;
  const priceN = Number(price) || 0;
  const feesN = Number(fees) || 0;
  const total = qtyN * priceN + feesN;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (assetId === null) {
      setError("Choose an asset.");
      return;
    }
    if (!(qtyN > 0)) {
      setError("Quantity must be greater than 0.");
      return;
    }
    if (!(priceN > 0)) {
      setError("Price per unit must be greater than 0.");
      return;
    }
    if (feesN < 0) {
      setError("Fees can't be negative.");
      return;
    }

    setSubmitting(true);
    try {
      await createBuy({
        assetId,
        occurredOn,
        quantity: qtyN,
        pricePerUnit: priceN,
        fees: feesN,
        notes,
      });
      setQuantity("");
      setPrice("");
      setFees("0");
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
        Each purchase is its own lot. It never merges with other purchases of the same asset.
      </p>

      <div>
        <label className={labelClass}>Asset</label>
        <select
          value={assetId ?? ""}
          onChange={(e) => setAssetId(e.target.value ? Number(e.target.value) : null)}
          className={inputClass}
        >
          {assets.map((a) => (
            <option key={a.id} value={a.id}>
              {a.symbol ? `${a.symbol} · ${a.name}` : a.name}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>Quantity</label>
          <input
            type="number"
            step="any"
            min="0"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className={monoInputClass}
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
        <div>
          <label className={labelClass}>Price per unit ({currencyCode})</label>
          <input
            type="number"
            step="any"
            min="0"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className={monoInputClass}
          />
        </div>
        <div>
          <label className={labelClass}>Fees ({currencyCode})</label>
          <input
            type="number"
            step="any"
            min="0"
            value={fees}
            onChange={(e) => setFees(e.target.value)}
            className={monoInputClass}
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

      <p className="text-xs text-muted">
        Total cost:{" "}
        <span className="font-mono text-foreground">
          {formatCurrency(total, currencyCode, locale)}
        </span>
      </p>

      {error && <p className={errorClass}>{error}</p>}

      <button type="submit" disabled={submitting} className={primaryButtonClass}>
        {submitting ? "Saving..." : "Register purchase"}
      </button>
    </form>
  );
}