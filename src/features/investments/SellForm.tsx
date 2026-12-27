import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createSell, listLots, type Asset, type Lot } from "./activityApi";
import { formatCurrency, formatDate, formatQuantity, todayIsoDate } from "../../shared/format";
import {
  inputClass,
  monoInputClass,
  labelClass,
  primaryButtonClass,
  errorClass,
  noticeClass,
} from "./formStyles";

interface SellFormProps {
  assets: Asset[];
  currencyCode: string;
  locale: string;
  onCreated: () => void;
}

const QTY_EPSILON = 1e-9;

export default function SellForm({ assets, currencyCode, locale, onCreated }: SellFormProps) {
  const [assetId, setAssetId] = useState<number | null>(assets[0]?.id ?? null);
  const [lots, setLots] = useState<Lot[]>([]);
  const [allocs, setAllocs] = useState<Record<number, string>>({});
  const [occurredOn, setOccurredOn] = useState(todayIsoDate());
  const [price, setPrice] = useState("");
  const [fees, setFees] = useState("0");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadLots = useCallback((id: number | null) => {
    if (id === null) {
      setLots([]);
      return Promise.resolve();
    }
    return listLots(id, true)
      .then(setLots)
      .catch((e) => setError(String(e)));
  }, []);

  useEffect(() => {
    setAllocs({});
    loadLots(assetId);
  }, [assetId, loadLots]);

  if (assets.length === 0) {
    return <p className={noticeClass}>Add an asset and register a purchase first.</p>;
  }

  const allocOf = (lotId: number) => Number(allocs[lotId] || 0) || 0;
  const totalQty = lots.reduce((sum, lot) => sum + allocOf(lot.id), 0);
  const priceN = Number(price) || 0;
  const feesN = Number(fees) || 0;

  const proceeds = totalQty * priceN - feesN;
  const cost = lots.reduce((sum, lot) => {
    const q = allocOf(lot.id);
    if (q <= 0) return sum;
    return sum + q * lot.pricePerUnit + (lot.fees * q) / lot.quantity;
  }, 0);
  const estimated = proceeds - cost;
  const showPreview = totalQty > 0 && priceN > 0;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (assetId === null) {
      setError("Choose an asset.");
      return;
    }

    const allocations = lots
      .map((lot) => ({ lot, quantity: allocOf(lot.id) }))
      .filter((a) => a.quantity > 0);

    if (allocations.length === 0) {
      setError("Choose how many units you sell from each purchase.");
      return;
    }
    const tooMuch = allocations.find((a) => a.quantity > a.lot.remaining + QTY_EPSILON);
    if (tooMuch) {
      setError(
        `Purchase #${tooMuch.lot.id} only has ${formatQuantity(tooMuch.lot.remaining, locale)} units left.`,
      );
      return;
    }
    if (!(priceN > 0)) {
      setError("Sale price per unit must be greater than 0.");
      return;
    }
    if (feesN < 0) {
      setError("Fees can't be negative.");
      return;
    }

    setSubmitting(true);
    try {
      await createSell({
        assetId,
        occurredOn,
        quantity: allocations.reduce((s, a) => s + a.quantity, 0),
        pricePerUnit: priceN,
        fees: feesN,
        notes,
        allocations: allocations.map((a) => ({
          buyTransactionId: a.lot.id,
          quantity: a.quantity,
        })),
      });
      setAllocs({});
      setPrice("");
      setFees("0");
      setNotes("");
      await loadLots(assetId);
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
        Choose which purchases this sale applies to. The profit of each part is calculated against
        its own purchase price.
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

      <div>
        <label className={labelClass}>Units to sell from each purchase</label>
        {lots.length === 0 ? (
          <p className={noticeClass}>This asset has no units available to sell.</p>
        ) : (
          <div className="space-y-2">
            {lots.map((lot) => (
              <div
                key={lot.id}
                className="flex items-center gap-3 bg-surface border border-border rounded-lg px-3 py-2"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-foreground">
                    #{lot.id} · {formatDate(lot.occurredOn, locale)}
                  </p>
                  <p className="text-xs text-muted">
                    {formatQuantity(lot.remaining, locale)} of {formatQuantity(lot.quantity, locale)}{" "}
                    left · bought at {formatCurrency(lot.pricePerUnit, currencyCode, locale)}
                  </p>
                </div>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={allocs[lot.id] ?? ""}
                  onChange={(e) => setAllocs((prev) => ({ ...prev, [lot.id]: e.target.value }))}
                  className="w-24 bg-card border border-border rounded-lg px-2 py-1.5 text-sm font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-brand"
                  placeholder="0"
                />
                <button
                  type="button"
                  onClick={() =>
                    setAllocs((prev) => ({
                      ...prev,
                      [lot.id]: String(Number(lot.remaining.toFixed(8))),
                    }))
                  }
                  className="text-xs text-brand hover:underline"
                >
                  All
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>Sale price per unit ({currencyCode})</label>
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
          <label className={labelClass}>Note (optional)</label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>

      {showPreview && (
        <div className="bg-surface border border-border rounded-lg px-3 py-2 space-y-1">
          <p className="text-xs text-muted">
            Units sold:{" "}
            <span className="font-mono text-foreground">{formatQuantity(totalQty, locale)}</span>
            {" · "}You receive:{" "}
            <span className="font-mono text-foreground">
              {formatCurrency(proceeds, currencyCode, locale)}
            </span>
          </p>
          <p className="text-xs text-muted">
            Result of this sale:{" "}
            <span
              className={`font-mono font-medium ${
                estimated > 0 ? "text-profit" : estimated < 0 ? "text-loss" : "text-foreground"
              }`}
            >
              {estimated > 0 ? "+" : estimated < 0 ? "-" : ""}
              {formatCurrency(Math.abs(estimated), currencyCode, locale)}
            </span>
          </p>
        </div>
      )}

      {error && <p className={errorClass}>{error}</p>}

      <button
        type="submit"
        disabled={submitting || lots.length === 0}
        className={primaryButtonClass}
      >
        {submitting ? "Saving..." : "Register sale"}
      </button>
    </form>
  );
}