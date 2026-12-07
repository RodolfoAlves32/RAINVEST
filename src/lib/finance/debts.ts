import { roundCents, splitInstallments, type Cents } from "../money";
import { addMonths, diffDays, type ISODate } from "../dates";
import type { AmortizationSystem, Debt, Transaction } from "../types";

export interface ScheduleRow { number: number; due_date: ISODate; amount: Cents; principal: Cents; interest: Cents; balance: Cents }

export const SYSTEM_LABEL: Record<AmortizationSystem, string> = {
  price: "Tabela Price (parcelas fixas)",
  sac: "SAC (amortização constante)",
  none: "Parcelas iguais sem juros",
};

/**
 * Gera o cronograma de pagamento.
 * - Price: PMT = P·i / (1 − (1+i)^−n); juros = saldo·i; amortização = PMT − juros.
 * - SAC: amortização = P/n; juros = saldo·i; parcela = amortização + juros.
 * - Sem juros: P dividido em n parcelas inteiras.
 * Taxa `rate` em % ao mês. Cada componente é arredondado para centavos e a última
 * parcela absorve a diferença, zerando o saldo exatamente.
 */
export function buildSchedule(principal: Cents, ratePctMonth: number, n: number, system: AmortizationSystem, firstDue: ISODate): ScheduleRow[] {
  const i = ratePctMonth / 100;
  const rows: ScheduleRow[] = [];
  let balance = principal;
  const anchor = Number(firstDue.slice(8, 10));
  if (system === "none" || i === 0) {
    const parts = splitInstallments(principal, n);
    parts.forEach((p, k) => {
      balance -= p;
      rows.push({ number: k + 1, due_date: addMonths(firstDue, k, anchor), amount: p, principal: p, interest: 0, balance });
    });
    return rows;
  }
  if (system === "price") {
    const pmt = roundCents((principal * i) / (1 - Math.pow(1 + i, -n)));
    for (let k = 0; k < n; k++) {
      const interest = roundCents(balance * i);
      let amort = pmt - interest;
      if (k === n - 1) amort = balance;
      balance -= amort;
      rows.push({ number: k + 1, due_date: addMonths(firstDue, k, anchor), amount: amort + interest, principal: amort, interest, balance });
    }
    return rows;
  }
  const amorts = splitInstallments(principal, n);
  for (let k = 0; k < n; k++) {
    const interest = roundCents(balance * i);
    const amort = k === n - 1 ? balance : amorts[k];
    balance -= amort;
    rows.push({ number: k + 1, due_date: addMonths(firstDue, k, anchor), amount: amort + interest, principal: amort, interest, balance });
  }
  return rows;
}

/** Valor presente de uma parcela futura (desconto composto à taxa do contrato). */
export function presentValue(amount: Cents, ratePctMonth: number, today: ISODate, due: ISODate): Cents {
  const months = Math.max(diffDays(today, due), 0) / 30;
  if (!ratePctMonth || months <= 0) return amount;
  return roundCents(amount / Math.pow(1 + ratePctMonth / 100, months));
}

export interface DebtStatus {
  debt: Debt;
  installments: Transaction[];
  paidCount: number;
  remainingCount: number;
  outstanding: Cents; // saldo devedor (principal em aberto)
  totalCost: Cents; // soma de todas as parcelas
  totalInterest: Cents;
  paidAmount: Cents;
  nextDue: Transaction | undefined;
  payoffDate: ISODate | undefined;
  payoffToday: Cents; // valor presente das parcelas em aberto
}

function openFraction(t: Transaction): number {
  if (t.status === "paid" || t.status === "cancelled") return 0;
  if (t.status === "partial") return (t.amount - t.paid_amount) / t.amount;
  return 1;
}

export function debtStatus(debt: Debt, txs: Transaction[], today: ISODate): DebtStatus {
  const inst = txs.filter((t) => t.debt_id === debt.id).sort((a, b) => (a.installment_number ?? 0) - (b.installment_number ?? 0));
  const open = inst.filter((t) => t.status !== "paid" && t.status !== "cancelled");
  const outstanding = inst.reduce((s, t) => s + roundCents((t.principal ?? t.amount) * openFraction(t)), 0);
  const payoffToday = open.reduce((s, t) => s + presentValue(roundCents(t.amount * openFraction(t)), debt.interest_rate, today, t.due_date ?? t.date), 0);
  return {
    debt,
    installments: inst,
    paidCount: inst.filter((t) => t.status === "paid").length,
    remainingCount: open.length,
    outstanding: debt.status === "active" ? outstanding : 0,
    totalCost: inst.reduce((s, t) => s + t.amount, 0),
    totalInterest: inst.reduce((s, t) => s + (t.interest ?? 0), 0),
    paidAmount: inst.reduce((s, t) => s + t.paid_amount, 0),
    nextDue: open[0],
    payoffDate: open.length ? (open[open.length - 1].due_date ?? undefined) : undefined,
    payoffToday,
  };
}

/** Simulação de amortização extraordinária (reduzir prazo ou reduzir parcela). */
export function simulateExtraAmortization(balance: Cents, ratePctMonth: number, remaining: number, system: AmortizationSystem, extra: Cents, mode: "term" | "installment", start: ISODate) {
  const before = buildSchedule(balance, ratePctMonth, remaining, system, start);
  const newBalance = Math.max(balance - extra, 0);
  if (newBalance === 0) return { before, after: [] as ScheduleRow[], interestSaved: before.reduce((s, r) => s + r.interest, 0) };
  let after: ScheduleRow[];
  if (mode === "installment") {
    after = buildSchedule(newBalance, ratePctMonth, remaining, system, start);
  } else {
    // mantém a parcela original (Price) e reduz o número de parcelas
    const target = before[0].amount;
    let n = remaining;
    for (let k = 1; k <= remaining; k++) {
      const s = buildSchedule(newBalance, ratePctMonth, k, system, start);
      if (s[0].amount <= target) { n = k; break; }
    }
    after = buildSchedule(newBalance, ratePctMonth, n, system, start);
  }
  const sumInt = (r: ScheduleRow[]) => r.reduce((s, x) => s + x.interest, 0);
  return { before, after, interestSaved: sumInt(before) - sumInt(after) };
}
