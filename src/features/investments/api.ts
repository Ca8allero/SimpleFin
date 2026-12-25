import { invoke } from "@tauri-apps/api/core";

export interface InvestmentPlan {
  initialInvestment: number;
  monthlyContribution: number;
  /** Percent per month, e.g. 3 means 3% */
  expectedMonthlyGrowthPercent: number;
  goalAmount: number;
  currencyCode: string;
}

interface RawInvestmentPlan {
  initial_investment: number;
  monthly_contribution: number;
  expected_monthly_growth_percent: number;
  goal_amount: number;
  currency_code: string;
}

export function getInvestmentPlan(): Promise<InvestmentPlan | null> {
  return invoke<RawInvestmentPlan | null>("get_investment_plan").then((r) =>
    r === null
      ? null
      : {
          initialInvestment: r.initial_investment,
          monthlyContribution: r.monthly_contribution,
          expectedMonthlyGrowthPercent: r.expected_monthly_growth_percent,
          goalAmount: r.goal_amount,
          currencyCode: r.currency_code,
        },
  );
}

export type InvestmentPlanInput = Omit<InvestmentPlan, "currencyCode">;

export function saveInvestmentPlan(plan: InvestmentPlanInput): Promise<void> {
  return invoke("save_investment_plan", {
    plan: {
      initial_investment: plan.initialInvestment,
      monthly_contribution: plan.monthlyContribution,
      expected_monthly_growth_percent: plan.expectedMonthlyGrowthPercent,
      goal_amount: plan.goalAmount,
    },
  });
}