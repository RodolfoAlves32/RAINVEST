import { splitInstallments, type Cents } from "../money";
import { addMonthsToKey, makeISO, monthKey, parseISO, daysInMonth, type ISODate, type MonthKey } from "../dates";
import type { Card, CardInstallment, CardPurchase, Transaction } from "../types";

type CardCycle = Pick<Card, "closing_day" | "due_day">;

/**
 * As faturas são identificadas pelo mês de VENCIMENTO (AAAA-MM).
 * Regra de fechamento: compras feitas no dia do fechamento ou depois entram na fatura seguinte.
 */
export function invoiceKeyForPurchase(purchaseDate: ISODate, card: CardCycle): MonthKey {
  const { y, m, d } = parseISO(purchaseDate);
  const closingThisMonth = Math.min(card.closing_day, daysInMonth(y, m));
  let closingMonth = monthKey(purchaseDate);
  if (d >= closingThisMonth) closingMonth = addMonthsToKey(closingMonth, 1);
  return card.due_day > card.closing_day ? closingMonth : addMonthsToKey(closingMonth, 1);
}

export function invoiceDates(key: MonthKey, card: CardCycle): { closing: ISODate; due: ISODate } {
  const [y, m] = key.split("-").map(Number);
  const due = makeISO(y, m, card.due_day);
  const closingKey = card.due_day > card.closing_day ? key : addMonthsToKey(key, -1);
  const [cy, cm] = closingKey.split("-").map(Number);
  return { closing: makeISO(cy, cm, card.closing_day), due };
}

export interface PlannedInstallment { number: number; total: number; amount: Cents; invoice_month: MonthKey }

/** Distribui uma compra parcelada nas faturas, respeitando o ciclo de fechamento do cartão. */
export function planInstallments(amount: Cents, installments: number, purchaseDate: ISODate, card: CardCycle): PlannedInstallment[] {
  const first = invoiceKeyForPurchase(purchaseDate, card);
  return splitInstallments(amount, installments).map((value, i) => ({
    number: i + 1,
    total: installments,
    amount: value,
    invoice_month: addMonthsToKey(first, i),
  }));
}

export type InvoiceStatus = "future" | "open" | "closed" | "paid" | "overdue" | "empty";

export interface Invoice {
  cardId: string;
  key: MonthKey;
  closing: ISODate;
  due: ISODate;
  total: Cents;
  paid: Cents;
  remaining: Cents;
  status: InvoiceStatus;
  partial: boolean;
  items: CardInstallment[];
}

export function cardPayments(cardId: string, txs: Transaction[]): Transaction[] {
  return txs.filter((t) => t.kind === "card_payment" && t.card_id === cardId && (t.status === "paid" || t.status === "partial"));
}

export function buildInvoices(card: Card, installments: CardInstallment[], txs: Transaction[], today: ISODate): Invoice[] {
  const mine = installments.filter((i) => i.card_id === card.id && i.status === "active");
  const payments = cardPayments(card.id, txs);
  const openKey = invoiceKeyForPurchase(today, card);
  const keys = new Set<MonthKey>([openKey]);
  mine.forEach((i) => keys.add(i.invoice_month));
  payments.forEach((p) => p.invoice_month && keys.add(p.invoice_month));
  return [...keys].sort().map((key) => {
    const items = mine.filter((i) => i.invoice_month === key);
    const total = items.reduce((s, i) => s + i.amount, 0);
    const paid = payments.filter((p) => p.invoice_month === key).reduce((s, p) => s + p.paid_amount, 0);
    const remaining = Math.max(total - paid, 0);
    const { closing, due } = invoiceDates(key, card);
    let status: InvoiceStatus;
    if (items.length === 0 && paid === 0) status = key > openKey ? "future" : key === openKey ? "open" : "empty";
    else if (total > 0 && remaining === 0 && today >= closing) status = "paid";
    else if (total <= 0 && today >= closing) status = "paid";
    else if (key > openKey) status = "future";
    else if (today < closing) status = "open";
    else if (today <= due) status = "closed";
    else status = "overdue";
    return { cardId: card.id, key, closing, due, total, paid, remaining, status, partial: paid > 0 && remaining > 0, items };
  });
}

export interface CardSummary {
  card: Card;
  used: Cents;
  available: Cents;
  usedPct: number;
  openInvoice: Invoice | undefined;
  invoices: Invoice[];
  remainingInstallments: Cents;
}

/** Limite utilizado = todas as cobranças ativas − todos os pagamentos de fatura. */
export function cardSummary(card: Card, installments: CardInstallment[], txs: Transaction[], today: ISODate): CardSummary {
  const charges = installments.filter((i) => i.card_id === card.id && i.status === "active").reduce((s, i) => s + i.amount, 0);
  const payments = cardPayments(card.id, txs).reduce((s, p) => s + p.paid_amount, 0);
  const used = Math.max(charges - payments, 0);
  const invoices = buildInvoices(card, installments, txs, today);
  const openKey = invoiceKeyForPurchase(today, card);
  return {
    card,
    used,
    available: card.limit_amount - used,
    usedPct: card.limit_amount ? (used / card.limit_amount) * 100 : 0,
    openInvoice: invoices.find((i) => i.key === openKey),
    invoices,
    remainingInstallments: invoices.filter((i) => i.key > openKey).reduce((s, i) => s + i.total, 0),
  };
}

/**
 * Estorno: parcelas em faturas ainda não fechadas são canceladas; o valor de parcelas
 * já faturadas volta como crédito na fatura aberta.
 */
export function planRefund(purchase: CardPurchase, items: CardInstallment[], card: CardCycle, today: ISODate) {
  const openKey = invoiceKeyForPurchase(today, card);
  const active = items.filter((i) => i.purchase_id === purchase.id && i.status === "active" && i.kind === "installment");
  const cancel = active.filter((i) => i.invoice_month >= openKey).map((i) => i.id);
  const credit = active.filter((i) => i.invoice_month < openKey).reduce((s, i) => s + i.amount, 0);
  return { cancelIds: cancel, creditAmount: credit, creditInvoice: openKey };
}

/** Antecipação: move parcelas futuras para a fatura aberta, com desconto opcional (em centavos). */
export function planAnticipation(items: CardInstallment[], ids: string[], card: CardCycle, today: ISODate) {
  const openKey = invoiceKeyForPurchase(today, card);
  const selected = items.filter((i) => ids.includes(i.id) && i.status === "active" && i.kind === "installment" && i.invoice_month > openKey);
  return { moveIds: selected.map((i) => i.id), targetInvoice: openKey, total: selected.reduce((s, i) => s + i.amount, 0) };
}
