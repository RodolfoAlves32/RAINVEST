import { roundCents, type Cents } from "../money";

/** Converte taxa anual em mensal equivalente (juros compostos). */
export const annualToMonthly = (annualPct: number) => (Math.pow(1 + annualPct / 100, 1 / 12) - 1) * 100;
export const monthlyToAnnual = (monthlyPct: number) => (Math.pow(1 + monthlyPct / 100, 12) - 1) * 100;

/** Tabela regressiva de IR sobre rendimentos de renda fixa (por prazo em dias). */
export function regressiveIncomeTaxRate(days: number): number {
  if (days <= 180) return 22.5;
  if (days <= 360) return 20;
  if (days <= 720) return 17.5;
  return 15;
}

export interface GrowthRow { month: number; contributed: Cents; interest: Cents; balance: Cents }

/**
 * Juros compostos com aportes mensais (aporte no fim de cada mês).
 * Os valores são mantidos em centavos e arredondados a cada mês.
 */
export function compoundGrowth(initial: Cents, monthly: Cents, monthlyRatePct: number, months: number, monthlyGrowthOfContributionPct = 0): GrowthRow[] {
  const i = monthlyRatePct / 100;
  let balance = initial;
  let contributed = initial;
  let interestTotal = 0;
  let aporte = monthly;
  const rows: GrowthRow[] = [{ month: 0, contributed, interest: 0, balance }];
  for (let m = 1; m <= months; m++) {
    const interest = roundCents(balance * i);
    interestTotal += interest;
    balance += interest + aporte;
    contributed += aporte;
    rows.push({ month: m, contributed, interest: interestTotal, balance });
    if (monthlyGrowthOfContributionPct) aporte = roundCents(aporte * (1 + monthlyGrowthOfContributionPct / 100));
  }
  return rows;
}

export interface FixedIncomeResult {
  rows: GrowthRow[];
  grossInterest: Cents;
  taxRate: number;
  tax: Cents;
  netFinal: Cents;
  grossFinal: Cents;
  contributed: Cents;
  netAnnualPct: number;
}

/**
 * Renda fixa: taxa anual informada diretamente ou como % do CDI.
 * IR estimado pela tabela regressiva sobre o rendimento total no prazo final (aproximação: considera
 * o prazo total para todos os aportes). LCI/LCA, LIG e poupança marcadas como isentas.
 */
export function fixedIncome(initial: Cents, monthly: Cents, annualRatePct: number, months: number, exempt: boolean): FixedIncomeResult {
  const rows = compoundGrowth(initial, monthly, annualToMonthly(annualRatePct), months);
  const last = rows[rows.length - 1];
  const grossInterest = last.balance - last.contributed;
  const taxRate = exempt ? 0 : regressiveIncomeTaxRate(Math.round(months * 30.4375));
  const tax = roundCents((Math.max(grossInterest, 0) * taxRate) / 100);
  const netFinal = last.balance - tax;
  const netAnnualPct = annualRatePct * (1 - taxRate / 100);
  return { rows, grossInterest, taxRate, tax, netFinal, grossFinal: last.balance, contributed: last.contributed, netAnnualPct };
}

/** Meses necessários para atingir um valor-alvo. Retorna null se inatingível em 100 anos. */
export function monthsToTarget(initial: Cents, monthly: Cents, monthlyRatePct: number, target: Cents): number | null {
  const i = monthlyRatePct / 100;
  let b = initial;
  for (let m = 0; m <= 1200; m++) {
    if (b >= target) return m;
    b = b + roundCents(b * i) + monthly;
  }
  return null;
}

/** Aporte mensal necessário para atingir `target` em `months` meses. */
export function requiredMonthly(initial: Cents, target: Cents, monthlyRatePct: number, months: number): Cents {
  if (months <= 0) return Math.max(target - initial, 0);
  const i = monthlyRatePct / 100;
  const fvInitial = initial * Math.pow(1 + i, months);
  const remaining = target - fvInitial;
  if (remaining <= 0) return 0;
  if (i === 0) return Math.ceil(remaining / months);
  return Math.ceil((remaining * i) / (Math.pow(1 + i, months) - 1));
}

/** Independência financeira: patrimônio necessário pela taxa de retirada segura informada. */
export function financialIndependence(monthlyCost: Cents, withdrawalRatePct: number, current: Cents, monthly: Cents, realAnnualReturnPct: number) {
  const target = roundCents((monthlyCost * 12) / (withdrawalRatePct / 100));
  const months = monthsToTarget(current, monthly, annualToMonthly(realAnnualReturnPct), target);
  const rows = compoundGrowth(current, monthly, annualToMonthly(realAnnualReturnPct), Math.min(months ?? 600, 600));
  return { target, months, rows };
}

/** Inflação: valor futuro necessário para manter o poder de compra e perda do dinheiro parado. */
export function inflationImpact(amount: Cents, annualInflationPct: number, years: number) {
  const rows: { year: number; nominalNeeded: Cents; purchasingPower: Cents }[] = [];
  for (let y = 0; y <= years; y++) {
    const f = Math.pow(1 + annualInflationPct / 100, y);
    rows.push({ year: y, nominalNeeded: roundCents(amount * f), purchasingPower: roundCents(amount / f) });
  }
  return rows;
}

/** Projeção patrimonial anual com aportes e retorno real. */
export function netWorthProjection(current: Cents, monthly: Cents, annualReturnPct: number, years: number) {
  const rows = compoundGrowth(current, monthly, annualToMonthly(annualReturnPct), years * 12);
  return rows.filter((r) => r.month % 12 === 0).map((r) => ({ year: r.month / 12, contributed: r.contributed, interest: r.interest, balance: r.balance }));
}

/** Custo Efetivo (aproximação): taxa mensal que iguala o valor liberado ao fluxo de parcelas. */
export function effectiveMonthlyRate(released: Cents, installments: Cents[]): number {
  let lo = 0, hi = 1;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    const pv = installments.reduce((s, p, idx) => s + p / Math.pow(1 + mid, idx + 1), 0);
    if (pv > released) lo = mid; else hi = mid;
  }
  return ((lo + hi) / 2) * 100;
}
