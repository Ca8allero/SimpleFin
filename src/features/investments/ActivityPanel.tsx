import { useState } from "react";
import type { Asset } from "./activityApi";
import AssetForm from "./AssetForm";
import BuyForm from "./BuyForm";
import CashMovementForm from "./CashMovementForm";
import SellForm from "./SellForm";

type Mode = "deposit" | "withdrawal" | "buy" | "sell" | "asset";

const MODES: { id: Mode; label: string }[] = [
  { id: "deposit", label: "Deposit" },
  { id: "withdrawal", label: "Withdrawal" },
  { id: "buy", label: "Buy" },
  { id: "sell", label: "Sell" },
  { id: "asset", label: "New asset" },
];

interface ActivityPanelProps {
  assets: Asset[];
  currencyCode: string;
  locale: string;
  onChanged: () => void;
}

export default function ActivityPanel({ assets, currencyCode, locale, onChanged }: ActivityPanelProps) {
  const [mode, setMode] = useState<Mode>("deposit");

  return (
    <div className="bg-card border border-border rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap gap-2">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              mode === m.id
                ? "bg-brand/15 text-brand border-brand/30"
                : "bg-surface text-muted border-border hover:text-foreground"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {mode === "deposit" && (
        <CashMovementForm
          key="deposit"
          kind="DEPOSIT"
          currencyCode={currencyCode}
          onCreated={onChanged}
        />
      )}
      {mode === "withdrawal" && (
        <CashMovementForm
          key="withdrawal"
          kind="WITHDRAWAL"
          currencyCode={currencyCode}
          onCreated={onChanged}
        />
      )}
      {mode === "buy" && (
        <BuyForm assets={assets} currencyCode={currencyCode} locale={locale} onCreated={onChanged} />
      )}
      {mode === "sell" && (
        <SellForm assets={assets} currencyCode={currencyCode} locale={locale} onCreated={onChanged} />
      )}
      {mode === "asset" && (
        <AssetForm
          onCreated={() => {
            onChanged();
            setMode("buy");
          }}
        />
      )}
    </div>
  );
}