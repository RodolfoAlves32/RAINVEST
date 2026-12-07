import type { Cents } from "../money";
import { addDays, addMonthsToKey, daysInMonth, diffDays, endOfMonth, monthKey, monthRange, parseISO, startOfMonth, type ISODate, type MonthKey } from "../dates";
import type { Transaction } from "../types";
import type { Engine } from "./engine";
import { expectedDate } from "./ledger";
import { invoiceDates, type Invoice } from "./cards";
import { occurrencesBetween } from "./recurrence";

/* ---------------------------------------------------------------- Orçamentos */

export type BudgetLevel = "ok" | "warning" | "over";

export interface BudgetRow {
  budgetId: string;
  categoryId: string;
  planned: Cents;
  used: Cents;
  pending: Cents;
  remaining: Cents;
  pct: number;
  projected: Cents;
  level: BudgetLevel;
}

export function budgetLevel(pct: number): BudgetLevel {
  if (pct > 100) return "over";
  if (pct >= 80) return "warning";
  return "ok";
}

/**
 * Utilizado = despesas realizadas do mês na categoria (inclui parcelas de cartão da fatura do mês).
 * Projeção (mês corrente) = realizado variável extrapolado linearmente pelos dias + fixos realizados + pendentes da categoria.
 */
export function budgetRows(engine: Engine, month: MonthKey): BudgetRow[] {
  const { today, currentMonth } = engine;
  return engine.data.budgets
    .filter((b) => b.month === month)
    .map((b) => {
      const es = engine.entries.filter((e) => e.kind === "expense" && e.month === month && e.categoryId === b.category_id);
      const used = es.filter((e) => e.realized).reduce((s, e) => s + e.amount, 0);
      const pending = es.filter((e) => !e.realized).reduce((s, e) => s + e.amount, 0);
      let projected = used + pending;
      if (month === currentMonth) {
        const { y, m, d } = parseISO(today);
        const dim = daysInMonth(y, m);
        const variableUsed = es.filter((e) => e.realized && !e.fixed && e.source === "tx").reduce((s, e) => s + e.amount, 0);
        projected = used - variableUsed + Math.round((variableUsed / d) * dim) + pending;
      }
      const pct = b.amount ? (used / b.amount) * 100 : 0;
      return { budgetId: b.id, categoryId: b.category_id, planned: b.amount, used, pending, remaining: b.amount - used, pct, projected, level: budgetLevel(pct) };
    });
}

/* ---------------------------------------------------------------- Pendências */

export type PendingGroup = "upcoming" | "today" | "overdue" | "paid" | "partial" | "scheduled" | "cancelled";

export const PENDING_GROUP_LABEL: Record<PendingGroup, string> = {
  upcoming: "A vencer",
  today: "Vencendo hoje",
  overdue: "Vencidas",
  paid: "Pagas",
  partial: "Parcialmente pagas",
  scheduled: "Agendadas",
  cancelled: "Canceladas",
};

export interface PendingItem {
  id: string;
  type: "tx" | "invoice";
  title: string;
  kind: string;
  amount: Cents;
  paid: Cents;
  remaining: Cents;
  date: ISODate;
  daysLeft: number;
  group: PendingGroup;
  urgency: "low" | "medium" | "high" | "critical";
  tx?: Transaction;
  invoice?: Invoice;
  cardId?: string;
}

export function pendingGroupOf(status: Transaction["status"], date: ISODate, today: ISODate): PendingGroup {
  if (status === "paid") return "paid";
  if (status === "cancelled") return "cancelled";
  if (date < today) return "overdue";
  if (status === "partial") return "partial";
  if (status === "scheduled") return "scheduled";
  if (date === today) return "today";
  return "upcoming";
}

function urgencyOf(days: number, group: PendingGroup): PendingItem["urgency"] {
  if (group === "paid" || group === "cancelled") return "low";
  if (days < 0) return "critical";
  if (days <= 2) return "high";
  if (days <= 7) return "medium";
  return "low";
}

/** Obrigações (despesas, dívidas, receitas a receber e faturas) com data entre from e to. */
export function pendingItems(engine: Engine, from: ISODate, to: ISODate, includeIncome = true): PendingItem[] {
  const { today } = engine;
  const out: PendingItem[] = [];
  for (const t of engine.data.transactions) {
    if (!["expense", "debt_payment", "income"].includes(t.kind)) continue;
    if (!includeIncome && t.kind === "income") continue;
    const d = expectedDate(t);
    // vencidas aparecem sempre, mesmo fora do período
    const overdueOpen = d < today && (t.status === "pending" || t.status === "partial" || t.status === "scheduled");
    if (!overdueOpen && (d < from || d > to)) continue;
    const group = pendingGroupOf(t.status, d, today);
    const days = diffDays(today, d);
    const paid = t.status === "paid" || t.status === "partial" ? t.paid_amount : 0;
    out.push({ id: t.id, type: "tx", title: t.description, kind: t.kind, amount: t.amount, paid, remaining: t.status === "cancelled" ? 0 : t.amount - paid, date: d, daysLeft: days, group, urgency: urgencyOf(days, group), tx: t });
  }
  for (const c of engine.cards) {
    for (const inv of c.invoices) {
      if (inv.total <= 0 && inv.paid === 0) continue;
      if (inv.status === "future" || inv.status === "open") continue;
      const overdueOpen = inv.status === "overdue";
      if (!overdueOpen && (inv.due < from || inv.due > to)) continue;
      let group: PendingGroup = inv.status === "paid" ? "paid" : inv.due < today ? "overdue" : inv.partial ? "partial" : inv.due === today ? "today" : "upcoming";
      if (inv.remaining === 0) group = "paid";
      const days = diffDays(today, inv.due);
      out.push({ id: `inv:${c.card.id}:${inv.key}`, type: "invoice", title: `Fatura ${c.card.name}`, kind: "card_payment", amount: inv.total, paid: inv.paid, remaining: inv.remaining, date: inv.due, daysLeft: days, group, urgency: urgencyOf(days, group), invoice: inv, cardId: c.card.id });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/* ---------------------------------------------------------------- Calendário */

export type CalendarEventType = "expense" | "income" | "invoice_due" | "invoice_closing" | "debt" | "subscription" | "investment_maturity" | "goal_deadline" | "transfer" | "investment";

export interface CalendarEvent {
  id: string;
  date: ISODate;
  type: CalendarEventType;
  title: string;
  amount: Cents | null;
  status: string;
  ref: { kind: "transaction" | "invoice" | "recurrence" | "investment" | "goal"; id: string; cardId?: string; key?: string };
  projected?: boolean;
}

export const CALENDAR_TYPE_LABEL: Record<CalendarEventType, string> = {
  expense: "Despesa",
  income: "Receita",
  invoice_due: "Vencimento de fatura",
  invoice_closing: "Fechamento de fatura",
  debt: "Parcela de dívida",
  subscription: "Assinatura / recorrência",
  investment_maturity: "Vencimento de investimento",
  goal_deadline: "Prazo de meta",
  transfer: "Transferência",
  investment: "Aporte / resgate",
};

export function calendarEvents(engine: Engine, from: ISODate, to: ISODate): CalendarEvent[] {
  const out: CalendarEvent[] = [];
  const { data } = engine;
  for (const t of data.transactions) {
    const d = t.status === "paid" ? (t.paid_date ?? expectedDate(t)) : expectedDate(t);
    if (d < from || d > to) continue;
    const type: CalendarEventType =
      t.kind === "income" || t.kind === "invest_income" ? "income"
        : t.kind === "debt_payment" ? "debt"
        : t.kind === "transfer" ? "transfer"
        : t.kind === "card_payment" ? "invoice_due"
        : t.kind === "invest_contribution" || t.kind === "invest_withdrawal" ? "investment"
        : t.recurrence_id ? "subscription" : "expense";
    out.push({ id: `tx:${t.id}`, date: d, type, title: t.description, amount: t.amount, status: t.status, ref: { kind: "transaction", id: t.id } });
  }
  for (const c of engine.cards) {
    for (const inv of c.invoices) {
      if (inv.total <= 0 && inv.status !== "open") continue;
      if (inv.due >= from && inv.due <= to) out.push({ id: `invdue:${c.card.id}:${inv.key}`, date: inv.due, type: "invoice_due", title: `Fatura ${c.card.name}`, amount: inv.total, status: inv.status, ref: { kind: "invoice", id: c.card.id, cardId: c.card.id, key: inv.key } });
      if (inv.closing >= from && inv.closing <= to) out.push({ id: `invclose:${c.card.id}:${inv.key}`, date: inv.closing, type: "invoice_closing", title: `Fechamento ${c.card.name}`, amount: null, status: inv.status, ref: { kind: "invoice", id: c.card.id, cardId: c.card.id, key: inv.key } });
    }
  }
  // ocorrências futuras de recorrências ainda não lançadas
  for (const r of data.recurrences) {
    if (r.status !== "active") continue;
    for (const d of occurrencesBetween(r, from, to)) {
      out.push({ id: `rec:${r.id}:${d}`, date: d, type: r.kind === "income" ? "income" : "subscription", title: r.description, amount: r.amount, status: "projected", projected: true, ref: { kind: "recurrence", id: r.id } });
    }
  }
  for (const i of data.investments) {
    if (i.active && i.maturity_date && i.maturity_date >= from && i.maturity_date <= to) out.push({ id: `invmat:${i.id}`, date: i.maturity_date, type: "investment_maturity", title: `Vencimento ${i.name}`, amount: null, status: "", ref: { kind: "investment", id: i.id } });
  }
  for (const g of data.goals) {
    if (g.status === "active" && g.deadline && g.deadline >= from && g.deadline <= to) out.push({ id: `goal:${g.id}`, date: g.deadline, type: "goal_deadline", title: `Meta: ${g.name}`, amount: g.target_amount, status: "", ref: { kind: "goal", id: g.id } });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : 1));
}

/* ---------------------------------------------------------------- Projeção */

export interface ProjectionAssumptions {
  extraIncomeMonthly: Cents;
  variableExpenseMonthly: Cents;
  plannedContributionMonthly: Cents;
  incomeChangePct: number; // aplicado nas receitas em cada cenário
  expenseChangePct: number;
}

export interface ProjectionMonth {
  month: MonthKey;
  realized: boolean;
  incomeKnown: Cents;
  incomeExtra: Cents;
  fixedExpenses: Cents; // lançamentos pendentes + recorrências
  invoices: Cents; // parcelas de cartão já contratadas
  debts: Cents;
  variable: Cents;
  contributions: Cents;
  net: Cents;
  endBalance: Cents;
}

export type Scenario = "optimistic" | "realistic" | "pessimistic";

export function defaultAssumptions(engine: Engine): ProjectionAssumptions {
  // média das despesas variáveis (não recorrentes, fora de cartão já contratado) dos últimos 3 meses fechados
  const months = [1, 2, 3].map((i) => addMonthsToKey(engine.currentMonth, -i));
  const variable = months.map((m) => engine.entries.filter((e) => e.kind === "expense" && e.month === m && e.realized && !e.fixed && !e.recurrence).reduce((s, e) => s + e.amount, 0));
  const nonZero = variable.filter((v) => v > 0);
  const avg = nonZero.length ? Math.round(nonZero.reduce((s, v) => s + v, 0) / nonZero.length) : 0;
  const goalsNeed = engine.goalProgress().filter((g) => g.goal.status === "active" && g.monthlyNeeded && g.goal.linked_type === "manual").reduce((s, g) => s + (g.monthlyNeeded ?? 0), 0);
  return { extraIncomeMonthly: 0, variableExpenseMonthly: avg, plannedContributionMonthly: goalsNeed, incomeChangePct: 10, expenseChangePct: 10 };
}

/**
 * Projeção mês a mês a partir do saldo realizado de hoje.
 * Valores conhecidos: pendências lançadas, ocorrências futuras de recorrências, parcelas de cartão e de dívidas.
 * Valores estimados: despesas variáveis e receitas extras (premissas editáveis).
 */
export function project(engine: Engine, horizon: number, a: ProjectionAssumptions, scenario: Scenario): ProjectionMonth[] {
  const incF = scenario === "optimistic" ? 1 + a.incomeChangePct / 100 : scenario === "pessimistic" ? 1 - a.incomeChangePct / 100 : 1;
  const expF = scenario === "optimistic" ? 1 - a.expenseChangePct / 100 : scenario === "pessimistic" ? 1 + a.expenseChangePct / 100 : 1;
  const { today, currentMonth, data } = engine;
  const months = monthRange(currentMonth, addMonthsToKey(currentMonth, horizon));
  let balance = engine.totalBalance;
  const res: ProjectionMonth[] = [];
  for (const m of months) {
    const from = m === currentMonth ? "0000-01-01" : startOfMonth(m);
    const to = endOfMonth(m);
    let incomeKnown = 0, fixed = 0, debts = 0, invoices = 0;
    for (const t of engine.openTxs) {
      const d = expectedDate(t);
      if (d < from || d > to) continue;
      const v = engine.openAmount(t);
      if (t.kind === "income" || t.kind === "invest_income") incomeKnown += v;
      else if (t.kind === "debt_payment") debts += v;
      else if (t.kind === "expense") fixed += v;
    }
    // recorrências ainda não lançadas
    for (const r of data.recurrences) {
      if (r.status !== "active") continue;
      const occ = occurrencesBetween(r, m === currentMonth ? today : from, to);
      for (const d of occ) {
        // evita duplicar com lançamento já materializado
        if (data.transactions.some((t) => t.recurrence_id === r.id && t.date === d)) continue;
        if (data.cardPurchases.some((p) => p.recurrence_id === r.id && p.purchase_date === d)) continue;
        if (r.kind === "income") incomeKnown += r.amount;
        else if (r.card_id) invoices += r.amount; // será cobrado no cartão
        else fixed += r.amount;
      }
    }
    for (const c of engine.cards) {
      for (const inv of c.invoices) {
        if (inv.remaining > 0 && inv.due >= from && inv.due <= to) invoices += inv.remaining;
      }
    }
    const isCurrent = m === currentMonth;
    const share = isCurrent ? Math.max(diffDays(today, endOfMonth(m)) + 1, 0) / daysInMonth(Number(m.slice(0, 4)), Number(m.slice(5, 7))) : 1;
    const variable = Math.round(a.variableExpenseMonthly * share * expF);
    const incomeExtra = Math.round(a.extraIncomeMonthly * share * incF);
    const contributions = Math.round(a.plannedContributionMonthly * (isCurrent ? share : 1));
    const inc = Math.round(incomeKnown * incF);
    const fx = Math.round(fixed * (scenario === "pessimistic" ? expF : 1));
    const net = inc + incomeExtra - fx - invoices - debts - variable - contributions;
    balance += net;
    res.push({ month: m, realized: false, incomeKnown: inc, incomeExtra, fixedExpenses: fx, invoices, debts, variable, contributions, net, endBalance: balance });
  }
  return res;
}

export function invoiceDueForKey(cardCycle: { closing_day: number; due_day: number }, key: MonthKey) {
  return invoiceDates(key, cardCycle).due;
}

export { addDays, monthKey };
