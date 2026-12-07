import type { Cents } from "../money";
import { addDays, addMonthsToKey, endOfMonth, monthKey, monthRange, startOfMonth, diffDays, type ISODate, type MonthKey } from "../dates";
import type { FinanceData, Goal, Transaction } from "../types";
import { accountBalances, flowEntries, transactionEffects, expectedDate, type FlowEntry } from "./ledger";
import { cardSummary, invoiceDates, type CardSummary, type Invoice } from "./cards";
import { computePosition, valueAt, type Position } from "./investments";
import { debtStatus, type DebtStatus } from "./debts";

export interface MonthStats {
  month: MonthKey;
  income: Cents; // realizado
  expense: Cents; // realizado (inclui parcelas de cartão da fatura do mês)
  incomeExpected: Cents; // realizado + previsto
  expenseExpected: Cents;
  result: Cents;
  resultExpected: Cents;
  fixed: Cents;
  variable: Cents;
  essential: Cents;
  savingsRate: number; // % sobre receita realizada
  byCategory: Map<string | null, Cents>;
  incomeByCategory: Map<string | null, Cents>;
}

export interface GoalProgress {
  goal: Goal;
  accumulated: Cents;
  remaining: Cents;
  pct: number;
  monthsLeft: number | null;
  monthlyNeeded: Cents | null;
  avgMonthly: Cents;
  forecastDate: ISODate | null;
  reached: boolean;
}

export type Engine = ReturnType<typeof createEngine>;

export function createEngine(data: FinanceData) {
  const today = data.today;
  const currentMonth = monthKey(today);
  const txs = data.transactions;

  const balances = accountBalances(data.accounts, txs);
  const activeAccounts = data.accounts.filter((a) => a.active);
  const totalBalance = activeAccounts.filter((a) => a.include_in_total).reduce((s, a) => s + (balances.get(a.id) ?? 0), 0);

  const cards: CardSummary[] = data.cards.map((c) => cardSummary(c, data.cardInstallments, txs, today));
  const cardsUsed = cards.reduce((s, c) => s + c.used, 0);

  const positions: Position[] = data.investments.map((i) => computePosition(i, data.investmentMovements));
  const totalInvested = positions.reduce((s, p) => s + p.currentValue, 0);
  const totalInvestedCost = positions.reduce((s, p) => s + p.costBasis, 0);

  const debts: DebtStatus[] = data.debts.map((d) => debtStatus(d, txs, today));
  const debtsOutstanding = debts.reduce((s, d) => s + d.outstanding, 0);

  const assetsValue = data.assets.filter((a) => a.active).reduce((s, a) => s + a.current_value, 0);

  const grossAssets = totalBalance + totalInvested + assetsValue;
  const liabilities = debtsOutstanding + cardsUsed;
  const netWorth = grossAssets - liabilities;

  const entries: FlowEntry[] = flowEntries(txs, data.cardPurchases, data.cardInstallments, data.cards, currentMonth);

  const monthCache = new Map<MonthKey, MonthStats>();
  function monthStats(month: MonthKey): MonthStats {
    const cached = monthCache.get(month);
    if (cached) return cached;
    let income = 0, expense = 0, incomeExpected = 0, expenseExpected = 0, fixed = 0, variable = 0, essential = 0;
    const byCategory = new Map<string | null, Cents>();
    const incomeByCategory = new Map<string | null, Cents>();
    for (const e of entries) {
      if (e.month !== month) continue;
      if (e.kind === "income") {
        incomeExpected += e.amount;
        if (e.realized) { income += e.amount; incomeByCategory.set(e.categoryId, (incomeByCategory.get(e.categoryId) ?? 0) + e.amount); }
      } else {
        expenseExpected += e.amount;
        if (e.realized) {
          expense += e.amount;
          if (e.fixed) fixed += e.amount; else variable += e.amount;
          if (e.essential) essential += e.amount;
          byCategory.set(e.categoryId, (byCategory.get(e.categoryId) ?? 0) + e.amount);
        }
      }
    }
    const stats: MonthStats = {
      month, income, expense, incomeExpected, expenseExpected,
      result: income - expense,
      resultExpected: incomeExpected - expenseExpected,
      fixed, variable, essential,
      savingsRate: income > 0 ? ((income - expense) / income) * 100 : 0,
      byCategory, incomeByCategory,
    };
    monthCache.set(month, stats);
    return stats;
  }

  /** Lançamentos pendentes que afetarão o saldo das contas (receitas, despesas, dívidas). */
  const openTxs = txs.filter((t) => (t.status === "pending" || t.status === "scheduled" || t.status === "partial") && t.kind !== "transfer");
  const openAmount = (t: Transaction) => t.amount - (t.status === "partial" ? t.paid_amount : 0);
  const signOf = (t: Transaction) => (t.kind === "income" || t.kind === "invest_income" || t.kind === "invest_withdrawal" ? 1 : -1);

  const allInvoices: Invoice[] = cards.flatMap((c) => c.invoices);

  /** Saldo previsto em uma data: saldo atual + pendências até a data − faturas a vencer até a data. */
  function forecastBalance(until: ISODate): Cents {
    let v = totalBalance;
    for (const t of openTxs) if (expectedDate(t) <= until) v += signOf(t) * openAmount(t);
    for (const inv of allInvoices) if (inv.remaining > 0 && inv.due <= until) v -= inv.remaining;
    return v;
  }

  /** Fluxo de caixa por mês: entradas e saídas efetivas nas contas (transferências internas excluídas). */
  function cashFlow(months: MonthKey[]) {
    const map = new Map(months.map((m) => [m, { month: m, inflow: 0, outflow: 0 }]));
    for (const t of txs) {
      if (t.kind === "transfer") continue;
      for (const e of transactionEffects(t)) {
        const row = map.get(monthKey(e.date));
        if (!row) continue;
        if (e.delta > 0) row.inflow += e.delta; else row.outflow -= e.delta;
      }
    }
    return [...map.values()].map((r) => ({ ...r, net: r.inflow - r.outflow }));
  }

  /** Saldo total ao fim de cada dia do mês informado. */
  function dailyBalance(month: MonthKey) {
    const start = startOfMonth(month);
    const end = month === currentMonth ? today : endOfMonth(month);
    const out: { date: ISODate; balance: Cents }[] = [];
    const included = new Set(activeAccounts.filter((a) => a.include_in_total).map((a) => a.id));
    const effects = txs.flatMap(transactionEffects).filter((e) => included.has(e.accountId));
    let base = activeAccounts.filter((a) => a.include_in_total).reduce((s, a) => s + a.initial_balance, 0);
    for (const e of effects) if (e.date < start) base += e.delta;
    let d = start;
    let guard = 0;
    while (d <= end && guard++ < 40) {
      const day = d;
      base += effects.filter((e) => e.date === day).reduce((s, e) => s + e.delta, 0);
      out.push({ date: day, balance: base });
      d = addDays(d, 1);
    }
    return out;
  }

  /** Evolução patrimonial: usa o snapshot mensal salvo; sem snapshot, reconstrói (estimativa). */
  function netWorthHistory(count = 12) {
    const months = monthRange(addMonthsToKey(currentMonth, -(count - 1)), currentMonth);
    const snaps = new Map(data.snapshots.map((s) => [s.month, s]));
    const purchaseById = new Map(data.cardPurchases.map((p) => [p.id, p]));
    return months.map((m) => {
      if (m === currentMonth) return { month: m, assets: grossAssets, liabilities, net: netWorth, estimated: false };
      const snap = snaps.get(m);
      if (snap) return { month: m, assets: snap.assets, liabilities: snap.liabilities, net: snap.net, estimated: false };
      const end = endOfMonth(m);
      const bal = accountBalances(activeAccounts.filter((a) => a.include_in_total), txs, end);
      const cash = [...bal.values()].reduce((s, v) => s + v, 0);
      const inv = data.investments.reduce((s, i) => s + valueAt(i, data.investmentMovements, data.valuations, end), 0);
      const ast = data.assets
        .filter((a) => !a.acquisition_date || a.acquisition_date <= end)
        .reduce((s, a) => {
          const v = data.valuations.filter((x) => x.entity === "asset" && x.entity_id === a.id && x.date <= end).sort((x, y) => (x.date < y.date ? 1 : -1))[0];
          return s + (v ? v.value : a.purchase_value || a.current_value);
        }, 0);
      const cardDebt = data.cardInstallments
        .filter((i) => i.status === "active")
        .filter((i) => {
          const p = purchaseById.get(i.purchase_id);
          return p && p.purchase_date <= end;
        })
        .reduce((s, i) => s + i.amount, 0) -
        txs.filter((t) => t.kind === "card_payment" && t.paid_amount > 0 && (t.paid_date ?? t.date) <= end).reduce((s, t) => s + t.paid_amount, 0);
      const debtOut = txs
        .filter((t) => t.debt_id)
        .filter((t) => {
          const d = data.debts.find((x) => x.id === t.debt_id);
          if (!d || d.first_due_date > addDays(end, 31)) return false;
          return !(t.status === "paid" && (t.paid_date ?? t.date) <= end);
        })
        .reduce((s, t) => s + (t.principal ?? t.amount), 0);
      const liab = Math.max(cardDebt, 0) + debtOut;
      return { month: m, assets: cash + inv + ast, liabilities: liab, net: cash + inv + ast - liab, estimated: true };
    });
  }

  function goalProgress(): GoalProgress[] {
    return data.goals.map((g) => {
      const contribs = data.goalContributions.filter((c) => c.goal_id === g.id);
      let accumulated = contribs.reduce((s, c) => s + c.amount, 0);
      if (g.linked_type === "account" && g.linked_id) accumulated = balances.get(g.linked_id) ?? 0;
      if (g.linked_type === "investment" && g.linked_id) accumulated = positions.find((p) => p.investment.id === g.linked_id)?.currentValue ?? 0;
      const remaining = Math.max(g.target_amount - accumulated, 0);
      let monthsLeft: number | null = null;
      let monthlyNeeded: Cents | null = null;
      if (g.deadline) {
        monthsLeft = Math.max(Math.ceil(diffDays(today, g.deadline) / 30.4375), 0);
        monthlyNeeded = monthsLeft > 0 ? Math.ceil(remaining / monthsLeft) : remaining;
      }
      // média mensal de aportes (desde o primeiro aporte ou criação)
      const sorted = contribs.map((c) => c.date).sort();
      const since = sorted[0] ?? g.created_at.slice(0, 10);
      const elapsedMonths = Math.max(diffDays(since, today) / 30.4375, 1);
      const avgMonthly = Math.round(contribs.reduce((s, c) => s + c.amount, 0) / elapsedMonths);
      let forecastDate: ISODate | null = null;
      if (remaining === 0) forecastDate = today;
      else if (avgMonthly > 0) forecastDate = addDays(today, Math.ceil((remaining / avgMonthly) * 30.4375));
      return {
        goal: g, accumulated, remaining,
        pct: g.target_amount ? Math.min((accumulated / g.target_amount) * 100, 100) : 0,
        monthsLeft, monthlyNeeded, avgMonthly, forecastDate, reached: accumulated >= g.target_amount,
      };
    });
  }

  /** Despesas com vencimento a partir de hoje (pendentes) ordenadas. */
  function upcoming(days = 30) {
    const limit = addDays(today, days);
    const items: { id: string; title: string; date: ISODate; amount: Cents; type: "tx" | "invoice"; kind: string; overdue: boolean; ref: Transaction | Invoice }[] = [];
    for (const t of openTxs) {
      const d = expectedDate(t);
      if (d <= limit) items.push({ id: t.id, title: t.description, date: d, amount: openAmount(t), type: "tx", kind: t.kind, overdue: d < today, ref: t });
    }
    for (const c of cards) {
      for (const inv of c.invoices) {
        if (inv.remaining > 0 && inv.status !== "future" && inv.due <= limit) items.push({ id: `inv:${c.card.id}:${inv.key}`, title: `Fatura ${c.card.name}`, date: inv.due, amount: inv.remaining, type: "invoice", kind: "card_payment", overdue: inv.due < today, ref: inv });
      }
    }
    return items.sort((a, b) => (a.date < b.date ? -1 : 1));
  }

  const monthEnd = endOfMonth(currentMonth);
  const cur = monthStats(currentMonth);
  const prev = monthStats(addMonthsToKey(currentMonth, -1));

  /** Renda comprometida: despesas fixas + parcelas de dívidas + faturas do mês sobre a receita do mês. */
  const committedBase = cur.incomeExpected;
  const committed = entries
    .filter((e) => e.kind === "expense" && e.month === currentMonth && (e.fixed || e.txKind === "debt_payment" || e.source === "card"))
    .reduce((s, e) => s + e.amount, 0);

  return {
    data, today, currentMonth,
    balances, totalBalance, activeAccounts,
    cards, cardsUsed, allInvoices,
    positions, totalInvested, totalInvestedCost,
    debts, debtsOutstanding,
    assetsValue, grossAssets, liabilities, netWorth,
    entries, monthStats, cashFlow, dailyBalance, netWorthHistory, goalProgress, upcoming,
    openTxs, openAmount, forecastBalance,
    forecastEndOfMonth: forecastBalance(monthEnd),
    current: cur, previous: prev,
    committedPct: committedBase > 0 ? (committed / committedBase) * 100 : 0,
    committed,
    categoryName: (id: string | null) => data.categories.find((c) => c.id === id)?.name ?? "Sem categoria",
    categoryColor: (id: string | null) => data.categories.find((c) => c.id === id)?.color ?? "#6b7280",
    accountName: (id: string | null) => data.accounts.find((a) => a.id === id)?.name ?? "—",
    cardName: (id: string | null) => data.cards.find((c) => c.id === id)?.name ?? "—",
    invoiceDatesFor: (cardId: string, key: MonthKey) => {
      const c = data.cards.find((x) => x.id === cardId);
      return c ? invoiceDates(key, c) : null;
    },
  };
}
