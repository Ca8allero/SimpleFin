import type { InvestmentKind, InvestmentTransactionRow } from "./activityApi";
import { formatCurrency, formatDate, formatQuantity } from "../../shared/format";

interface ActivityHistoryProps {
  transactions: InvestmentTransactionRow[];
  currencyCode: string;
  locale: string;
}

const KIND_LABEL: Record<InvestmentKind, string> = {
  DEPOSIT: "Deposit",
  WITHDRAWAL: "Withdrawal",
  BUY: "Buy",
  SELL: "Sell",
  DIVIDEND: "Dividend",
  FEE: "Fee",
  TAX: "Tax",
  ADJUSTMENT: "Adjustment",
};

const KIND_BADGE: Record<InvestmentKind, string> = {
  DEPOSIT: "bg-info/10 text-info border-info/20",
  WITHDRAWAL: "bg-warning/10 text-warning border-warning/20",
  BUY: "bg-brand/10 text-brand border-brand/20",
  SELL: "bg-forecast/10 text-forecast border-forecast/20",
  DIVIDEND: "bg-surface text-muted border-border",
  FEE: "bg-surface text-muted border-border",
  TAX: "bg-surface text-muted border-border",
  ADJUSTMENT: "bg-surface text-muted border-border",
};

export default function ActivityHistory({ transactions, currencyCode, locale }: ActivityHistoryProps) {
  const money = (n: number) => formatCurrency(n, currencyCode, locale);

  if (transactions.length === 0) {
    return (
      <div className="bg-card border border-border rounded-xl p-8 text-center">
        <p className="text-sm text-muted">No investment activity yet.</p>
      </div>
    );
  }

  return (
    <div className="bg-card border border-border rounded-xl divide-y divide-border overflow-hidden">
      {transactions.map((tx) => {
        const isAssetMove = tx.kind === "BUY" || tx.kind === "SELL";
        const title = isAssetMove
          ? tx.assetSymbol ?? tx.assetName ?? "Asset"
          : KIND_LABEL[tx.kind];

        let detail = formatDate(tx.occurredOn, locale);
        if (isAssetMove && tx.quantity !== null && tx.pricePerUnit !== null) {
          detail = `${formatQuantity(tx.quantity, locale)} × ${money(tx.pricePerUnit)}${
            tx.fees > 0 ? ` · fees ${money(tx.fees)}` : ""
          } · ${detail}`;
        }
        if (tx.notes) {
          detail += ` · ${tx.notes}`;
        }

        let primary = "";
        let primaryClass = "text-foreground";
        let secondary: string | null = null;

        if (tx.kind === "DEPOSIT") {
          primary = `+${money(tx.totalAmount)}`;
        } else if (tx.kind === "WITHDRAWAL") {
          primary = `-${money(tx.totalAmount)}`;
          primaryClass = "text-warning";
        } else if (tx.kind === "BUY") {
          primary = money(tx.totalAmount);
          secondary = "total cost";
        } else if (tx.kind === "SELL") {
          const p = tx.realizedProfit ?? 0;
          primary = `${p > 0 ? "+" : p < 0 ? "-" : ""}${money(Math.abs(p))}`;
          primaryClass = p > 0 ? "text-profit" : p < 0 ? "text-loss" : "text-foreground";
          secondary = `received ${money(tx.totalAmount)}`;
        } else {
          primary = money(tx.totalAmount);
        }

        return (
          <div key={tx.id} className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`shrink-0 font-mono text-[10px] uppercase tracking-wider border rounded px-1.5 py-0.5 ${KIND_BADGE[tx.kind]}`}
              >
                {KIND_LABEL[tx.kind]}
              </span>
              <div className="min-w-0">
                <p className="text-sm text-foreground truncate">{title}</p>
                <p className="text-xs text-muted truncate">{detail}</p>
              </div>
            </div>
            <div className="text-right shrink-0">
              <p className={`font-mono text-sm font-medium ${primaryClass}`}>{primary}</p>
              {secondary && <p className="text-xs text-muted">{secondary}</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}