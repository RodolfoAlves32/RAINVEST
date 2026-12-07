import type { Cents } from "../money";
import { monthKey, type ISODate, type MonthKey } from "../dates";
import type { Account, CardInstallment, CardPurchase, Card, Transaction, TxKind } from "../types";
import { invoiceDates } from "./cards";

/** Tipos que ENTRAM na conta (aumentam saldo). */
export const INFLOW_KINDS: TxKind[] = ["income", "invest_withdrawal", "invest_income"];
/** Tipos que SAEM da conta (reduzem saldo). */
export const OUTFLOW_KINDS: TxKind[] = ["expense", "card_payment", "invest_contribution", "debt_payment"];
/** Tipos considerados RECEITA nos indicadores (aportes/resgates e transferências NÃO são). */
export const INCOME_KINDS: TxKind[] = ["income", "invest_income"];
/** Tipos considerados DESPESA (pagamento de fatura NÃO é: a despesa já foi contada na compra no cartão). */
export const EXPENSE_KINDS: TxKind[] = ["expense", "debt_payment"];

export const isRealized = (t: Transaction) => t.status === "paid" || t.status === "partial";

/** Data efetiva de um lançamento realizado. */
export const effectiveDate = (t: Transaction): ISODate => t.paid_date ?? t.due_date ?? t.date;
/** Data de referência de um lançamento pendente. */
export const expectedDate = (t: Transaction): ISODate => t.due_date ?? t.date;

export interface Effect { accountId: string; delta: Cents; date: ISODate }

/** Efeitos de um lançamento sobre os saldos. Somente o valor efetivamente pago/recebido conta. */
export function transactionEffects(t: Transaction): Effect[] {
  if (!isRealized(t) || t.paid_amount <= 0) return [];
  const date = effectiveDate(t);
  const v = t.paid_amount;
  if (t.kind === "transfer") {
    const out: Effect[] = [];
    if (t.account_id) out.push({ accountId: t.account_id, delta: -v, date });
    if (t.to_account_id) out.push({ accountId: t.to_account_id, delta: v, date });
    return out;
  }
  if (!t.account_id) return [];
  if (INFLOW_KINDS.includes(t.kind)) return [{ accountId: t.account_id, delta: v, date }];
  return [{ accountId: t.account_id, delta: -v, date }];
}

export function accountBalances(accounts: Account[], txs: Transaction[], upTo?: ISODate): Map<string, Cents> {
  const map = new Map<string, Cents>();
  for (const a of accounts) map.set(a.id, a.initial_balance);
  for (const t of txs) {
    for (const e of transactionEffects(t)) {
      if (upTo && e.date > upTo) continue;
      if (map.has(e.accountId)) map.set(e.accountId, (map.get(e.accountId) ?? 0) + e.delta);
    }
  }
  return map;
}

/** Entrada unificada de despesa/receita para relatórios (lançamentos + parcelas de cartão). */
export interface FlowEntry {
  id: string;
  source: "tx" | "card";
  kind: "income" | "expense";
  description: string;
  date: ISODate; // data de referência (realizada ou prevista)
  month: MonthKey;
  amount: Cents;
  realized: boolean;
  categoryId: string | null;
  subcategory: string;
  fixed: boolean;
  essential: boolean;
  accountId: string | null;
  cardId: string | null;
  paymentMethod: string;
  recurrence: boolean;
  txKind?: TxKind;
}

/**
 * Lista de entradas de receita/despesa.
 * - Lançamentos: a parte paga é "realizada" na data do pagamento; o restante é "previsto" no vencimento.
 * - Cartão: cada parcela é despesa no mês de vencimento da fatura. O pagamento da fatura não é despesa.
 */
export function flowEntries(
  txs: Transaction[],
  purchases: CardPurchase[],
  installments: CardInstallment[],
  cards: Card[],
  currentMonth: MonthKey,
): FlowEntry[] {
  const out: FlowEntry[] = [];
  for (const t of txs) {
    const isInc = INCOME_KINDS.includes(t.kind);
    const isExp = EXPENSE_KINDS.includes(t.kind);
    if (!isInc && !isExp) continue;
    if (t.status === "cancelled") continue;
    const base = {
      source: "tx" as const,
      kind: isInc ? ("income" as const) : ("expense" as const),
      description: t.description,
      categoryId: t.category_id,
      subcategory: t.subcategory,
      fixed: t.fixed,
      essential: t.essential,
      accountId: t.account_id,
      cardId: null,
      paymentMethod: t.payment_method,
      recurrence: !!t.recurrence_id || !!t.debt_id,
      txKind: t.kind,
    };
    if (t.paid_amount > 0 && isRealized(t)) {
      const d = effectiveDate(t);
      out.push({ ...base, id: t.id, date: d, month: monthKey(d), amount: t.paid_amount, realized: true });
    }
    const rest = t.amount - (isRealized(t) ? t.paid_amount : 0);
    if (t.status !== "paid" && rest > 0) {
      const d = expectedDate(t);
      out.push({ ...base, id: `${t.id}:open`, date: d, month: monthKey(d), amount: rest, realized: false });
    }
  }
  const pMap = new Map(purchases.map((p) => [p.id, p]));
  const cMap = new Map(cards.map((c) => [c.id, c]));
  for (const i of installments) {
    if (i.status !== "active") continue;
    const p = pMap.get(i.purchase_id);
    const card = cMap.get(i.card_id);
    if (!p || !card) continue;
    const due = invoiceDates(i.invoice_month, card).due;
    out.push({
      id: i.id,
      source: "card",
      kind: "expense",
      description: i.total > 1 ? `${p.description} (${i.number}/${i.total})` : p.description,
      date: due,
      month: i.invoice_month,
      amount: i.amount,
      realized: i.invoice_month <= currentMonth,
      categoryId: p.category_id,
      subcategory: p.subcategory,
      fixed: p.fixed,
      essential: p.essential,
      accountId: null,
      cardId: i.card_id,
      paymentMethod: "credit_card",
      recurrence: !!p.recurrence_id,
    });
  }
  return out;
}
