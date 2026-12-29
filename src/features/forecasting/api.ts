import { invoke } from "@tauri-apps/api/core";

export interface MonthlyPoint {
  /** "YYYY-MM" */
  month: string;
  netContribution: number;
  realizedProfit: number;
  salesCount: number;
  capitalEnd: number;
  portfolioValueEnd: number;
}

export interface PortfolioHistory {
  currencyCode: string;
  /** "YYYY-MM-DD", the day the plan was first saved */
  planStartedOn: string | null;
  months: MonthlyPoint[];
}

interface RawMonthlyPoint {
  month: string;
  net_contribution: number;
  realized_profit: number;
  sales_count: number;
  capital_end: number;
  portfolio_value_end: number;
}

interface RawPortfolioHistory {
  currency_code: string;
  plan_started_on: string | null;
  months: RawMonthlyPoint[];
}

export function getPortfolioHistory(year: number, month: number): Promise<PortfolioHistory> {
  return invoke<RawPortfolioHistory>("portfolio_history", { year, month }).then((r) => ({
    currencyCode: r.currency_code,
    planStartedOn: r.plan_started_on,
    months: r.months.map((m) => ({
      month: m.month,
      netContribution: m.net_contribution,
      realizedProfit: m.realized_profit,
      salesCount: m.sales_count,
      capitalEnd: m.capital_end,
      portfolioValueEnd: m.portfolio_value_end,
    })),
  }));
}