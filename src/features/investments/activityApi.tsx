import { invoke } from "@tauri-apps/api/core";

// ── Assets ───────────────────────────────────────────────

export type AssetType = "stock" | "etf" | "fund" | "bond" | "crypto" | "other";

export const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  stock: "Stock",
  etf: "ETF",
  fund: "Fund",
  bond: "Bond",
  crypto: "Crypto",
  other: "Other",
};

export interface Asset {
  id: number;
  name: string;
  symbol: string | null;
  assetType: AssetType;
  currencyCode: string;
}

interface RawAsset {
  id: number;
  name: string;
  symbol: string | null;
  asset_type: AssetType;
  currency_code: string;
}

export function listAssets(): Promise<Asset[]> {
  return invoke<RawAsset[]>("list_assets").then((rows) =>
    rows.map((r) => ({
      id: r.id,
      name: r.name,
      symbol: r.symbol,
      assetType: r.asset_type,
      currencyCode: r.currency_code,
    })),
  );
}

export function createAsset(asset: {
  name: string;
  symbol: string;
  assetType: AssetType;
}): Promise<number> {
  return invoke("create_asset", {
    asset: {
      name: asset.name,
      symbol: asset.symbol || null,
      asset_type: asset.assetType,
    },
  });
}

// ── Manual cash movements ────────────────────────────────

export function createCashMovement(movement: {
  kind: "DEPOSIT" | "WITHDRAWAL";
  amount: number;
  occurredOn: string;
  notes: string;
}): Promise<number> {
  return invoke("create_cash_movement", {
    movement: {
      kind: movement.kind,
      amount: movement.amount,
      occurred_on: movement.occurredOn,
      notes: movement.notes || null,
    },
  });
}

// ── Buy ──────────────────────────────────────────────────

export function createBuy(buy: {
  assetId: number;
  occurredOn: string;
  quantity: number;
  pricePerUnit: number;
  fees: number;
  notes: string;
}): Promise<number> {
  return invoke("create_buy", {
    buy: {
      asset_id: buy.assetId,
      occurred_on: buy.occurredOn,
      quantity: buy.quantity,
      price_per_unit: buy.pricePerUnit,
      fees: buy.fees,
      notes: buy.notes || null,
    },
  });
}

// ── Lots and sell ────────────────────────────────────────

export interface Lot {
  id: number;
  assetId: number;
  assetName: string;
  assetSymbol: string | null;
  occurredOn: string;
  quantity: number;
  pricePerUnit: number;
  fees: number;
  remaining: number;
}

interface RawLot {
  id: number;
  asset_id: number;
  asset_name: string;
  asset_symbol: string | null;
  occurred_on: string;
  quantity: number;
  price_per_unit: number;
  fees: number;
  remaining: number;
}

export function listLots(assetId: number | null, onlyOpen: boolean): Promise<Lot[]> {
  return invoke<RawLot[]>("list_lots", { assetId, onlyOpen }).then((rows) =>
    rows.map((r) => ({
      id: r.id,
      assetId: r.asset_id,
      assetName: r.asset_name,
      assetSymbol: r.asset_symbol,
      occurredOn: r.occurred_on,
      quantity: r.quantity,
      pricePerUnit: r.price_per_unit,
      fees: r.fees,
      remaining: r.remaining,
    })),
  );
}

export function createSell(sell: {
  assetId: number;
  occurredOn: string;
  quantity: number;
  pricePerUnit: number;
  fees: number;
  notes: string;
  allocations: { buyTransactionId: number; quantity: number }[];
}): Promise<number> {
  return invoke("create_sell", {
    sell: {
      asset_id: sell.assetId,
      occurred_on: sell.occurredOn,
      quantity: sell.quantity,
      price_per_unit: sell.pricePerUnit,
      fees: sell.fees,
      notes: sell.notes || null,
      allocations: sell.allocations.map((a) => ({
        buy_transaction_id: a.buyTransactionId,
        quantity: a.quantity,
      })),
    },
  });
}

// ── History ──────────────────────────────────────────────

export type InvestmentKind =
  | "DEPOSIT"
  | "WITHDRAWAL"
  | "BUY"
  | "SELL"
  | "DIVIDEND"
  | "FEE"
  | "TAX"
  | "ADJUSTMENT";

export interface InvestmentTransactionRow {
  id: number;
  kind: InvestmentKind;
  occurredOn: string;
  assetName: string | null;
  assetSymbol: string | null;
  quantity: number | null;
  pricePerUnit: number | null;
  fees: number;
  totalAmount: number;
  notes: string | null;
  realizedProfit: number | null;
}

interface RawInvestmentTransactionRow {
  id: number;
  kind: InvestmentKind;
  occurred_on: string;
  asset_name: string | null;
  asset_symbol: string | null;
  quantity: number | null;
  price_per_unit: number | null;
  fees: number;
  total_amount: number;
  notes: string | null;
  realized_profit: number | null;
}

export function listInvestmentTransactions(): Promise<InvestmentTransactionRow[]> {
  return invoke<RawInvestmentTransactionRow[]>("list_investment_transactions").then((rows) =>
    rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      occurredOn: r.occurred_on,
      assetName: r.asset_name,
      assetSymbol: r.asset_symbol,
      quantity: r.quantity,
      pricePerUnit: r.price_per_unit,
      fees: r.fees,
      totalAmount: r.total_amount,
      notes: r.notes,
      realizedProfit: r.realized_profit,
    })),
  );
}

// ── Portfolio summary ────────────────────────────────────

export interface PortfolioSummary {
  currencyCode: string;
  totalDeposits: number;
  totalWithdrawals: number;
  capitalInvested: number;
  realizedProfit: number;
  portfolioValue: number;
  roiPercent: number | null;
  monthDeposits: number;
}

interface RawPortfolioSummary {
  currency_code: string;
  total_deposits: number;
  total_withdrawals: number;
  capital_invested: number;
  realized_profit: number;
  portfolio_value: number;
  roi_percent: number | null;
  month_deposits: number;
}

export function getPortfolioSummary(year: number, month: number): Promise<PortfolioSummary> {
  return invoke<RawPortfolioSummary>("portfolio_summary", { year, month }).then((r) => ({
    currencyCode: r.currency_code,
    totalDeposits: r.total_deposits,
    totalWithdrawals: r.total_withdrawals,
    capitalInvested: r.capital_invested,
    realizedProfit: r.realized_profit,
    portfolioValue: r.portfolio_value,
    roiPercent: r.roi_percent,
    monthDeposits: r.month_deposits,
  }));
}