import type { ZodType } from "zod";
import type { Db, Queryable } from "./db";
import { ApiError } from "./http";
import * as S from "../validation/schemas";
import { addMonthsToKey, endOfMonth, monthKey, todayISO, type ISODate } from "../dates";
import { planAnticipation, planInstallments, planRefund, invoiceKeyForPurchase } from "../finance/cards";
import { buildSchedule, presentValue } from "../finance/debts";
import { nextOccurrence } from "../finance/recurrence";
import { createEngine } from "../finance/engine";
import type { Card, CardInstallment, CardPurchase, FinanceData, Recurrence, Transaction, UserInfo } from "../types";

type Row = Record<string, unknown>;

/* ============================================================== utilitários SQL */

async function insert(q: Queryable, table: string, data: Row): Promise<Row> {
  const keys = Object.keys(data).filter((k) => data[k] !== undefined);
  const cols = keys.map((k) => `"${k}"`).join(",");
  const vals = keys.map((_, i) => `$${i + 1}`).join(",");
  const { rows } = await q.query<Row>(`INSERT INTO ${table} (${cols}) VALUES (${vals}) RETURNING *`, keys.map((k) => toDb(data[k])));
  return rows[0];
}

async function update(q: Queryable, table: string, userId: string, id: string, data: Row): Promise<Row> {
  const keys = Object.keys(data).filter((k) => data[k] !== undefined);
  if (!keys.length) return (await getOwned(q, table, userId, id));
  const sets = keys.map((k, i) => `"${k}" = $${i + 3}`).join(",");
  const { rows } = await q.query<Row>(`UPDATE ${table} SET ${sets} WHERE id = $1 AND user_id = $2 RETURNING *`, [id, userId, ...keys.map((k) => toDb(data[k]))]);
  if (!rows[0]) throw new ApiError(404, "Registro não encontrado");
  return rows[0];
}

const toDb = (v: unknown) => (v !== null && typeof v === "object" && !(v instanceof Date) && !Buffer.isBuffer(v) ? JSON.stringify(v) : v);

export async function getOwned<T = Row>(q: Queryable, table: string, userId: string, id: string): Promise<T> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError(404, "Registro não encontrado");
  const { rows } = await q.query<T>(`SELECT * FROM ${table} WHERE id = $1 AND user_id = $2`, [id, userId]);
  if (!rows[0]) throw new ApiError(404, "Registro não encontrado");
  return rows[0];
}

/** Garante que IDs referenciados pertencem ao usuário (isolamento entre usuários). */
async function checkRefs(q: Queryable, userId: string, data: Row, fks: Record<string, string>) {
  for (const [col, table] of Object.entries(fks)) {
    const v = data[col];
    if (v === null || v === undefined || v === "") continue;
    const { rows } = await q.query(`SELECT 1 FROM ${table} WHERE id = $1 AND user_id = $2`, [v, userId]);
    if (!rows.length) throw new ApiError(422, "Referência inválida", { [col]: "Registro não encontrado" });
  }
}

/* ============================================================== recursos (CRUD) */

interface ResourceDef {
  table: string;
  create: ZodType<Row>;
  update?: ZodType<Row>;
  fks?: Record<string, string>;
  omit?: string[];
  prepare?: (q: Queryable, userId: string, data: Row, existing?: Row) => Promise<Row> | Row;
  afterCreate?: (q: Queryable, userId: string, row: Row, input: Row) => Promise<void>;
  afterUpdate?: (q: Queryable, userId: string, row: Row, prev: Row, input: Row) => Promise<void>;
  beforeDelete?: (q: Queryable, userId: string, row: Row) => Promise<boolean | void>; // true = já tratado
}

const ACC = { account_id: "accounts" };
const CAT = { category_id: "categories" };

async function createCardInstallments(q: Queryable, userId: string, purchase: Row) {
  const card = await getOwned<Card>(q, "cards", userId, purchase.card_id as string);
  const plan = planInstallments(purchase.amount as number, purchase.installments as number, purchase.purchase_date as string, card);
  for (const p of plan) {
    await insert(q, "card_installments", { user_id: userId, purchase_id: purchase.id, card_id: card.id, number: p.number, total: p.total, amount: p.amount, invoice_month: p.invoice_month, original_invoice_month: p.invoice_month });
  }
}

async function syncMovementTransaction(q: Queryable, userId: string, mv: Row) {
  await q.query(`DELETE FROM transactions WHERE investment_movement_id = $1 AND user_id = $2`, [mv.id, userId]);
  if (!mv.account_id) return;
  const inv = await getOwned<Row>(q, "investments", userId, mv.investment_id as string);
  const kind = mv.kind === "buy" ? "invest_contribution" : mv.kind === "sell" ? "invest_withdrawal" : "invest_income";
  const label = mv.kind === "buy" ? "Aporte" : mv.kind === "sell" ? "Resgate" : "Proventos";
  let category_id: string | null = null;
  if (kind === "invest_income") {
    const { rows } = await q.query<{ id: string }>(`SELECT id FROM categories WHERE user_id = $1 AND kind = 'income' AND name IN ('Dividendos','Rendimentos') ORDER BY name LIMIT 1`, [userId]);
    category_id = rows[0]?.id ?? null;
  }
  await insert(q, "transactions", {
    user_id: userId, kind, description: `${label} — ${inv.ticker || inv.name}`, amount: mv.amount, paid_amount: mv.amount, status: "paid",
    date: mv.date, paid_date: mv.date, account_id: mv.account_id, investment_movement_id: mv.id, category_id, payment_method: "transfer",
  });
}

async function applyValuation(q: Queryable, userId: string, v: Row) {
  if (v.entity === "investment") {
    const inv = await getOwned<Row>(q, "investments", userId, v.entity_id as string);
    if (!inv.value_updated_at || (inv.value_updated_at as string) <= (v.date as string)) {
      const patch: Row = { value_updated_at: v.date, price_source: "manual" };
      if (inv.valuation_mode === "manual") patch.current_value = v.value;
      else if (typeof v.unit_price === "number") patch.current_price = v.unit_price;
      await update(q, "investments", userId, inv.id as string, patch);
    }
  } else {
    await getOwned(q, "assets", userId, v.entity_id as string);
    await q.query(`UPDATE assets SET current_value = $3 WHERE id = $1 AND user_id = $2`, [v.entity_id, userId, v.value]);
  }
}

export const RESOURCES: Record<string, ResourceDef> = {
  accounts: { table: "accounts", create: S.accountSchema as never },
  categories: {
    table: "categories",
    create: S.categorySchema as never,
    beforeDelete: async (q, userId, row) => {
      const { rows } = await q.query<{ n: number }>(
        `SELECT (SELECT count(*) FROM transactions WHERE category_id = $1)::int + (SELECT count(*) FROM card_purchases WHERE category_id = $1)::int AS n`, [row.id]);
      if (rows[0].n > 0) {
        // categoria em uso: arquiva em vez de excluir, preservando o histórico
        await q.query(`UPDATE categories SET archived = true WHERE id = $1 AND user_id = $2`, [row.id, userId]);
        return true;
      }
    },
  },
  transactions: {
    table: "transactions",
    create: S.transactionSchema as never,
    fks: { ...ACC, to_account_id: "accounts", card_id: "cards", ...CAT },
    prepare: (_q, _u, data, existing) => {
      if (existing?.investment_movement_id) throw new ApiError(422, "Este lançamento é gerado por uma movimentação de investimento. Edite-a na página de Investimentos.");
      const n = S.normalizeTransaction(data as S.TransactionInput, todayISO());
      if (existing?.debt_id) {
        // parcelas de dívida mantêm o vínculo e o tipo
        n.kind = "debt_payment";
      }
      return { ...n, updated_at: new Date().toISOString() };
    },
    beforeDelete: async (q, userId, row) => {
      if (row.investment_movement_id) {
        await q.query(`DELETE FROM investment_movements WHERE id = $1 AND user_id = $2`, [row.investment_movement_id, userId]);
        return true;
      }
    },
  },
  cards: { table: "cards", create: S.cardSchema as never, fks: ACC },
  card_purchases: {
    table: "card_purchases",
    create: S.cardPurchaseSchema as never,
    fks: { card_id: "cards", ...CAT },
    prepare: (_q, _u, data, existing) => {
      if (existing?.status === "refunded") throw new ApiError(422, "Compra estornada não pode ser editada");
      return data;
    },
    afterCreate: (q, userId, row) => createCardInstallments(q, userId, row),
    afterUpdate: async (q, userId, row, prev) => {
      const changed = ["amount", "installments", "purchase_date", "card_id"].some((k) => row[k] !== prev[k]);
      if (changed) {
        await q.query(`DELETE FROM card_installments WHERE purchase_id = $1 AND user_id = $2`, [row.id, userId]);
        await createCardInstallments(q, userId, row);
      }
    },
  },
  recurrences: {
    table: "recurrences",
    create: S.recurrenceSchema as never,
    fks: { ...ACC, card_id: "cards", ...CAT },
    prepare: (_q, _u, data, existing) => {
      const out = { ...data };
      if (!out.next_date) out.next_date = existing?.next_date ?? out.start_date;
      if (out.status === "cancelled" && !out.cancelled_at) out.cancelled_at = todayISO();
      if (out.status !== "cancelled") out.cancelled_at = null;
      return out;
    },
    afterUpdate: async (q, userId, row, prev) => {
      if (row.amount !== prev.amount) {
        await insert(q, "recurrence_price_changes", { user_id: userId, recurrence_id: row.id, old_amount: prev.amount, new_amount: row.amount, changed_at: todayISO() });
        await q.query(`UPDATE transactions SET amount = $3 WHERE recurrence_id = $1 AND user_id = $2 AND status IN ('pending','scheduled') AND date >= $4`, [row.id, userId, row.amount, todayISO()]);
      }
    },
    beforeDelete: async (q, userId, row) => {
      // remove lançamentos futuros ainda pendentes; mantém o histórico realizado
      await q.query(`DELETE FROM transactions WHERE recurrence_id = $1 AND user_id = $2 AND status IN ('pending','scheduled')`, [row.id, userId]);
    },
  },
  budgets: { table: "budgets", create: S.budgetSchema as never, fks: CAT },
  investments: { table: "investments", create: S.investmentSchema as never },
  investment_movements: {
    table: "investment_movements",
    create: S.investmentMovementSchema as never,
    fks: { investment_id: "investments", ...ACC },
    afterCreate: (q, userId, row) => syncMovementTransaction(q, userId, row),
    afterUpdate: (q, userId, row) => syncMovementTransaction(q, userId, row),
  },
  valuations: {
    table: "valuations",
    create: S.valuationSchema as never,
    omit: ["unit_price"],
    afterCreate: (q, userId, row, input) => applyValuation(q, userId, { ...row, unit_price: input.unit_price }),
  },
  debts: {
    table: "debts",
    create: S.debtSchema as never,
    update: S.debtUpdateSchema as never,
    fks: { ...ACC, ...CAT },
    omit: ["paid_installments"],
    afterCreate: async (q, userId, row, input) => {
      const schedule = buildSchedule(row.original_amount as number, Number(row.interest_rate), row.installments as number, row.system as never, row.first_due_date as string);
      const alreadyPaid = Math.min(Number(input.paid_installments ?? 0), schedule.length);
      for (const s of schedule) {
        const paid = s.number <= alreadyPaid;
        await insert(q, "transactions", {
          user_id: userId, kind: "debt_payment", description: `${row.name} — parcela ${s.number}/${schedule.length}`,
          amount: s.amount, paid_amount: paid ? s.amount : 0, status: paid ? "paid" : "pending",
          date: s.due_date, due_date: s.due_date, paid_date: paid ? s.due_date : null,
          // parcelas pagas antes do cadastro não movimentam contas (account_id nulo)
          account_id: paid ? null : row.account_id, category_id: row.category_id, debt_id: row.id,
          installment_number: s.number, installment_total: schedule.length, principal: s.principal, interest: s.interest,
          fixed: true, essential: true, payment_method: "bank_slip",
        });
      }
    },
    afterUpdate: async (q, userId, row) => {
      await q.query(`UPDATE transactions SET account_id = $3, category_id = $4 WHERE debt_id = $1 AND user_id = $2 AND status IN ('pending','scheduled')`, [row.id, userId, row.account_id, row.category_id]);
      if (row.status === "cancelled") await q.query(`UPDATE transactions SET status = 'cancelled', paid_amount = 0 WHERE debt_id = $1 AND user_id = $2 AND status IN ('pending','scheduled')`, [row.id, userId]);
    },
  },
  goals: {
    table: "goals",
    create: S.goalSchema as never,
    prepare: async (q, userId, data) => {
      if (data.linked_type === "account") await checkRefs(q, userId, data, { linked_id: "accounts" });
      if (data.linked_type === "investment") await checkRefs(q, userId, data, { linked_id: "investments" });
      if (data.linked_type === "manual") data.linked_id = null;
      return data;
    },
  },
  goal_contributions: { table: "goal_contributions", create: S.goalContributionSchema as never, fks: { goal_id: "goals" } },
  assets: { table: "assets", create: S.assetSchema as never },
};

export function resource(name: string): ResourceDef {
  const r = RESOURCES[name];
  if (!r) throw new ApiError(404, "Recurso inexistente");
  return r;
}

export async function createResource(db: Db, userId: string, name: string, body: unknown) {
  const r = resource(name);
  const input = r.create.parse(body) as Row;
  return db.tx(async (q) => {
    await checkRefs(q, userId, input, r.fks ?? {});
    let data: Row = { ...input };
    if (r.prepare) data = await r.prepare(q, userId, data);
    for (const k of r.omit ?? []) delete data[k];
    const row = await insert(q, r.table, { ...data, user_id: userId });
    if (r.afterCreate) await r.afterCreate(q, userId, row, input);
    return row;
  });
}

export async function updateResource(db: Db, userId: string, name: string, id: string, body: unknown) {
  const r = resource(name);
  const input = (r.update ?? r.create).parse(body) as Row;
  return db.tx(async (q) => {
    const prev = await getOwned<Row>(q, r.table, userId, id);
    await checkRefs(q, userId, input, r.fks ?? {});
    let data: Row = { ...input };
    if (r.prepare) data = await r.prepare(q, userId, data, prev);
    for (const k of r.omit ?? []) delete data[k];
    const row = await update(q, r.table, userId, id, data);
    if (r.afterUpdate) await r.afterUpdate(q, userId, row, prev, input);
    return row;
  });
}

export async function deleteResource(db: Db, userId: string, name: string, id: string) {
  const r = resource(name);
  return db.tx(async (q) => {
    const row = await getOwned<Row>(q, r.table, userId, id);
    if (r.beforeDelete && (await r.beforeDelete(q, userId, row))) return { ok: true };
    if (name === "valuations") {
      await q.query(`DELETE FROM valuations WHERE id = $1 AND user_id = $2`, [id, userId]);
      return { ok: true };
    }
    if (name === "investments" || name === "assets") await q.query(`DELETE FROM valuations WHERE entity_id = $1 AND user_id = $2`, [id, userId]);
    await q.query(`DELETE FROM ${r.table} WHERE id = $1 AND user_id = $2`, [id, userId]);
    return { ok: true };
  });
}

/* ============================================================== ações financeiras */

/** Baixa (total ou parcial) de um lançamento pendente. Atualiza o saldo da conta escolhida. */
export async function payTransaction(db: Db, userId: string, body: unknown) {
  const v = S.payActionSchema.parse(body);
  return db.tx(async (q) => {
    const t = await getOwned<Transaction>(q, "transactions", userId, v.id);
    await checkRefs(q, userId, v, ACC);
    if (t.status === "paid") throw new ApiError(422, "Este lançamento já está quitado");
    if (t.status === "cancelled") throw new ApiError(422, "Lançamento cancelado");
    if (t.kind === "transfer") throw new ApiError(422, "Use a edição da transferência");
    const paidSoFar = t.status === "partial" ? t.paid_amount : 0;
    const remaining = t.amount - paidSoFar;
    if (v.amount > remaining) throw new ApiError(422, "Valor maior que o saldo em aberto", { amount: "Máximo: valor em aberto" });
    if (t.status === "partial" && t.account_id && t.account_id !== v.account_id)
      throw new ApiError(422, "Pagamentos parciais devem usar a mesma conta do primeiro pagamento", { account_id: "Use a mesma conta" });
    const paid = paidSoFar + v.amount;
    return update(q, "transactions", userId, t.id, { paid_amount: paid, status: paid === t.amount ? "paid" : "partial", account_id: v.account_id, paid_date: v.paid_date, updated_at: new Date().toISOString() });
  });
}

/** Desfaz a baixa: volta o lançamento para pendente e remove o efeito no saldo. */
export async function unpayTransaction(db: Db, userId: string, id: string) {
  return db.tx(async (q) => {
    const t = await getOwned<Transaction>(q, "transactions", userId, id);
    if (t.kind === "transfer" || t.kind === "card_payment" || t.investment_movement_id) throw new ApiError(422, "Exclua este lançamento em vez de estornar a baixa");
    return update(q, "transactions", userId, id, { status: "pending", paid_amount: 0, paid_date: null, updated_at: new Date().toISOString() });
  });
}

async function invoiceRemaining(q: Queryable, userId: string, cardId: string, key: string) {
  const { rows } = await q.query<{ total: number; paid: number }>(
    `SELECT COALESCE((SELECT sum(amount) FROM card_installments WHERE user_id = $1 AND card_id = $2 AND invoice_month = $3 AND status = 'active'),0)::bigint AS total,
            COALESCE((SELECT sum(paid_amount) FROM transactions WHERE user_id = $1 AND card_id = $2 AND invoice_month = $3 AND kind = 'card_payment' AND status IN ('paid','partial')),0)::bigint AS paid`,
    [userId, cardId, key]);
  return Number(rows[0].total) - Number(rows[0].paid);
}

/** Pagamento de fatura: sai dinheiro da conta, mas NÃO é despesa (as compras já foram contabilizadas). */
export async function payInvoice(db: Db, userId: string, body: unknown) {
  const v = S.invoicePaymentSchema.parse(body);
  return db.tx(async (q) => {
    const card = await getOwned<Card>(q, "cards", userId, v.card_id);
    await checkRefs(q, userId, v, ACC);
    const remaining = await invoiceRemaining(q, userId, card.id, v.invoice_month);
    if (remaining <= 0) throw new ApiError(422, "Esta fatura não possui saldo em aberto");
    if (v.amount > remaining) throw new ApiError(422, "Valor maior que o saldo da fatura", { amount: "Máximo: saldo da fatura" });
    return insert(q, "transactions", {
      user_id: userId, kind: "card_payment", description: `Pagamento fatura ${card.name} ${v.invoice_month.slice(5)}/${v.invoice_month.slice(0, 4)}`,
      amount: v.amount, paid_amount: v.amount, status: "paid", date: v.paid_date, paid_date: v.paid_date,
      account_id: v.account_id, card_id: card.id, invoice_month: v.invoice_month, payment_method: "transfer",
    });
  });
}

export async function refundPurchase(db: Db, userId: string, body: unknown, today = todayISO()) {
  const v = S.refundSchema.parse(body);
  return db.tx(async (q) => {
    const p = await getOwned<CardPurchase>(q, "card_purchases", userId, v.purchase_id);
    if (p.status === "refunded") throw new ApiError(422, "Compra já estornada");
    const card = await getOwned<Card>(q, "cards", userId, p.card_id);
    const { rows: items } = await q.query<CardInstallment>(`SELECT * FROM card_installments WHERE purchase_id = $1 AND user_id = $2`, [p.id, userId]);
    const plan = planRefund(p, items, card, today);
    for (const id of plan.cancelIds) await q.query(`UPDATE card_installments SET status = 'refunded' WHERE id = $1 AND user_id = $2`, [id, userId]);
    if (plan.creditAmount > 0) {
      await insert(q, "card_installments", { user_id: userId, purchase_id: p.id, card_id: card.id, number: 0, total: p.installments, amount: -plan.creditAmount, invoice_month: plan.creditInvoice, kind: "refund_credit" });
    }
    return update(q, "card_purchases", userId, p.id, { status: "refunded", refunded_at: today });
  });
}

export async function anticipateInstallments(db: Db, userId: string, body: unknown, today = todayISO()) {
  const v = S.anticipateSchema.parse(body);
  return db.tx(async (q) => {
    const { rows: items } = await q.query<CardInstallment>(`SELECT * FROM card_installments WHERE id = ANY($1::uuid[]) AND user_id = $2`, [v.installment_ids, userId]);
    if (!items.length) throw new ApiError(404, "Parcelas não encontradas");
    const cardIds = new Set(items.map((i) => i.card_id));
    if (cardIds.size > 1) throw new ApiError(422, "Selecione parcelas de um único cartão");
    const card = await getOwned<Card>(q, "cards", userId, items[0].card_id);
    const plan = planAnticipation(items, v.installment_ids, card, today);
    if (!plan.moveIds.length) throw new ApiError(422, "Somente parcelas de faturas futuras podem ser antecipadas");
    if (v.discount > plan.total) throw new ApiError(422, "Desconto maior que o total antecipado", { discount: "Desconto inválido" });
    for (const id of plan.moveIds) await q.query(`UPDATE card_installments SET invoice_month = $3, anticipated = true WHERE id = $1 AND user_id = $2`, [id, userId, plan.targetInvoice]);
    if (v.discount > 0) await insert(q, "card_installments", { user_id: userId, purchase_id: items[0].purchase_id, card_id: card.id, number: 0, total: 0, amount: -v.discount, invoice_month: plan.targetInvoice, kind: "discount" });
    return { moved: plan.moveIds.length, invoice: plan.targetInvoice };
  });
}

/** Antecipação/quitação de parcelas de dívida com desconto pelo valor presente à taxa do contrato. */
export async function anticipateDebt(db: Db, userId: string, body: unknown, today = todayISO()) {
  const v = S.debtAnticipateSchema.parse(body);
  return db.tx(async (q) => {
    const debt = await getOwned<Row>(q, "debts", userId, v.debt_id);
    await checkRefs(q, userId, v, ACC);
    const { rows } = await q.query<Transaction>(`SELECT * FROM transactions WHERE id = ANY($1::uuid[]) AND user_id = $2 AND debt_id = $3 AND status IN ('pending','scheduled','partial')`, [v.installment_ids, userId, debt.id]);
    if (!rows.length) throw new ApiError(422, "Nenhuma parcela em aberto selecionada");
    let total = 0;
    for (const t of rows) {
      const open = t.amount - (t.status === "partial" ? t.paid_amount : 0);
      const pay = v.use_discount ? presentValue(open, Number(debt.interest_rate), today, t.due_date ?? t.date) : open;
      const discount = open - pay;
      const newAmount = t.amount - discount;
      total += pay;
      await update(q, "transactions", userId, t.id, {
        amount: newAmount, paid_amount: newAmount, status: "paid", paid_date: v.paid_date, account_id: t.status === "partial" && t.account_id ? t.account_id : v.account_id,
        interest: Math.max((t.interest ?? 0) - discount, 0),
        notes: discount > 0 ? `${t.notes ? t.notes + "\n" : ""}Antecipada em ${v.paid_date.split("-").reverse().join("/")} com desconto de R$ ${(discount / 100).toFixed(2).replace(".", ",")} (valor presente).` : t.notes,
        updated_at: new Date().toISOString(),
      });
    }
    const { rows: left } = await q.query<{ n: number }>(`SELECT count(*)::int AS n FROM transactions WHERE debt_id = $1 AND status IN ('pending','scheduled','partial')`, [debt.id]);
    if (left[0].n === 0) await q.query(`UPDATE debts SET status = 'settled' WHERE id = $1`, [debt.id]);
    return { paid: total, count: rows.length };
  });
}

/* ============================================================== recorrências */

/**
 * Gera os lançamentos das recorrências ativas:
 * - em conta: lançamentos PENDENTES até o fim do mês seguinte (não alteram o saldo realizado);
 * - no cartão: a compra é lançada na data da cobrança (apenas até hoje).
 * Idempotente: índices únicos (recurrence_id, data) impedem duplicidade.
 */
export async function materializeRecurrences(q: Queryable, userId: string, today = todayISO()) {
  const { rows } = await q.query<Recurrence>(`SELECT * FROM recurrences WHERE user_id = $1 AND status = 'active'`, [userId]);
  const horizon = endOfMonth(addMonthsToKey(monthKey(today), 1));
  let created = 0;
  for (const r of rows) {
    let next = r.next_date;
    const limit = r.card_id ? today : horizon;
    const anchor = Number(r.start_date.slice(8, 10));
    let guard = 0;
    while (next <= limit && (!r.end_date || next <= r.end_date) && guard++ < 120) {
      if (r.card_id) {
        const res = await q.query(
          `INSERT INTO card_purchases (user_id, card_id, description, amount, installments, purchase_date, category_id, subcategory, fixed, essential, recurrence_id)
           VALUES ($1,$2,$3,$4,1,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING RETURNING *`,
          [userId, r.card_id, r.description, r.amount, next, r.category_id, r.subcategory, r.fixed, r.essential, r.id]);
        if (res.rows[0]) { await createCardInstallments(q, userId, res.rows[0] as Row); created++; }
      } else {
        const res = await q.query(
          `INSERT INTO transactions (user_id, kind, description, amount, status, date, due_date, account_id, category_id, subcategory, payment_method, fixed, essential, recurrence_id)
           VALUES ($1,$2,$3,$4,'pending',$5,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT DO NOTHING RETURNING id`,
          [userId, r.kind, r.description, r.amount, next, r.account_id, r.category_id, r.subcategory, r.payment_method, r.fixed, r.essential, r.id]);
        if (res.rows[0]) created++;
      }
      next = nextOccurrence(next, r.frequency, r.interval_days, anchor);
    }
    if (next !== r.next_date) await q.query(`UPDATE recurrences SET next_date = $3 WHERE id = $1 AND user_id = $2`, [r.id, userId, next]);
  }
  return created;
}

/* ============================================================== carga de dados */

const TABLE_QUERIES: Record<string, string> = {
  accounts: `SELECT * FROM accounts WHERE user_id = $1 ORDER BY created_at`,
  categories: `SELECT * FROM categories WHERE user_id = $1 ORDER BY kind, name`,
  transactions: `SELECT t.*, (SELECT count(*)::int FROM attachments a WHERE a.transaction_id = t.id) AS attachments_count FROM transactions t WHERE t.user_id = $1 ORDER BY t.date DESC, t.created_at DESC`,
  cards: `SELECT * FROM cards WHERE user_id = $1 ORDER BY created_at`,
  cardPurchases: `SELECT * FROM card_purchases WHERE user_id = $1 ORDER BY purchase_date DESC, created_at DESC`,
  cardInstallments: `SELECT * FROM card_installments WHERE user_id = $1 ORDER BY invoice_month, number`,
  recurrences: `SELECT * FROM recurrences WHERE user_id = $1 ORDER BY description`,
  priceChanges: `SELECT * FROM recurrence_price_changes WHERE user_id = $1 ORDER BY changed_at DESC`,
  budgets: `SELECT * FROM budgets WHERE user_id = $1`,
  investments: `SELECT * FROM investments WHERE user_id = $1 ORDER BY name`,
  investmentMovements: `SELECT * FROM investment_movements WHERE user_id = $1 ORDER BY date DESC, created_at DESC`,
  debts: `SELECT * FROM debts WHERE user_id = $1 ORDER BY created_at`,
  goals: `SELECT * FROM goals WHERE user_id = $1 ORDER BY created_at`,
  goalContributions: `SELECT * FROM goal_contributions WHERE user_id = $1 ORDER BY date DESC`,
  assets: `SELECT * FROM assets WHERE user_id = $1 ORDER BY created_at`,
  valuations: `SELECT * FROM valuations WHERE user_id = $1 ORDER BY date`,
  snapshots: `SELECT month, assets, liabilities, net FROM net_worth_snapshots WHERE user_id = $1 ORDER BY month`,
  imports: `SELECT * FROM imports WHERE user_id = $1 ORDER BY created_at DESC`,
  notificationStates: `SELECT key, state FROM notification_states WHERE user_id = $1`,
};

export async function loadData(db: Db, user: UserInfo, today = todayISO()): Promise<FinanceData> {
  await db.tx((q) => materializeRecurrences(q, user.id, today));
  const entries = await Promise.all(Object.entries(TABLE_QUERIES).map(async ([k, sql]) => [k, (await db.query(sql, [user.id])).rows] as const));
  const data = { user, today, ...Object.fromEntries(entries) } as unknown as FinanceData;
  // snapshot patrimonial do mês corrente (alimenta o gráfico de evolução)
  const engine = createEngine(data);
  const month = monthKey(today);
  await db.query(
    `INSERT INTO net_worth_snapshots(user_id, month, assets, liabilities, net, details, updated_at) VALUES ($1,$2,$3,$4,$5,$6, now())
     ON CONFLICT (user_id, month) DO UPDATE SET assets = EXCLUDED.assets, liabilities = EXCLUDED.liabilities, net = EXCLUDED.net, details = EXCLUDED.details, updated_at = now()`,
    [user.id, month, engine.grossAssets, engine.liabilities, engine.netWorth, JSON.stringify({ cash: engine.totalBalance, invested: engine.totalInvested, assets: engine.assetsValue, debts: engine.debtsOutstanding, cards: engine.cardsUsed })],
  );
  const snap = data.snapshots.find((s) => s.month === month);
  if (snap) Object.assign(snap, { assets: engine.grossAssets, liabilities: engine.liabilities, net: engine.netWorth });
  else data.snapshots.push({ month, assets: engine.grossAssets, liabilities: engine.liabilities, net: engine.netWorth });
  return data;
}

/* ============================================================== importação */

export interface ImportCommit {
  filename: string;
  format: string;
  target: "account" | "card";
  account_id?: string | null;
  card_id?: string | null;
  skipped: number;
  rows: { date: ISODate; description: string; amount: number; category_id: string | null; external_id?: string | null }[];
}

export async function commitImport(db: Db, userId: string, body: ImportCommit) {
  if (!body || !Array.isArray(body.rows) || !body.rows.length) throw new ApiError(422, "Nenhuma linha selecionada para importar");
  if (body.rows.length > 5000) throw new ApiError(422, "Limite de 5.000 linhas por importação");
  for (const r of body.rows) {
    if (!S.isoDate.safeParse(r.date).success || !Number.isInteger(r.amount) || r.amount === 0 || !r.description?.trim())
      throw new ApiError(422, `Linha inválida: ${r.description ?? ""}`);
  }
  return db.tx(async (q) => {
    if (body.target === "account") await checkRefs(q, userId, { account_id: body.account_id }, ACC);
    else await checkRefs(q, userId, { card_id: body.card_id }, { card_id: "cards" });
    if (!body.account_id && !body.card_id) throw new ApiError(422, "Selecione a conta ou cartão de destino");
    const imp = await insert(q, "imports", { user_id: userId, filename: String(body.filename).slice(0, 200), format: String(body.format).slice(0, 10), account_id: body.target === "account" ? body.account_id : null, imported_count: body.rows.length, skipped_count: body.skipped ?? 0 });
    for (const r of body.rows) {
      if (r.category_id) await checkRefs(q, userId, { category_id: r.category_id }, CAT);
      if (body.target === "account") {
        await insert(q, "transactions", {
          user_id: userId, kind: r.amount > 0 ? "income" : "expense", description: r.description.trim().slice(0, 200), amount: Math.abs(r.amount), paid_amount: Math.abs(r.amount),
          status: "paid", date: r.date, paid_date: r.date, account_id: body.account_id, category_id: r.category_id, import_id: imp.id, external_id: r.external_id ?? null, payment_method: "other",
        });
      } else if (r.amount < 0 || body.format === "card") {
        const row = await insert(q, "card_purchases", { user_id: userId, card_id: body.card_id, description: r.description.trim().slice(0, 200), amount: Math.abs(r.amount), installments: 1, purchase_date: r.date, category_id: r.category_id, import_id: imp.id });
        await createCardInstallments(q, userId, row);
      }
    }
    return imp;
  });
}

export async function undoImport(db: Db, userId: string, id: string) {
  return db.tx(async (q) => {
    await getOwned(q, "imports", userId, id);
    await q.query(`DELETE FROM transactions WHERE import_id = $1 AND user_id = $2`, [id, userId]);
    await q.query(`DELETE FROM card_purchases WHERE import_id = $1 AND user_id = $2`, [id, userId]);
    await q.query(`DELETE FROM imports WHERE id = $1 AND user_id = $2`, [id, userId]);
    return { ok: true };
  });
}

/* ============================================================== backup e restauração */

const BACKUP_TABLES = [
  "accounts", "categories", "cards", "recurrences", "recurrence_price_changes", "debts", "imports", "investments", "investment_movements",
  "transactions", "card_purchases", "card_installments", "budgets", "goals", "goal_contributions", "assets", "valuations", "net_worth_snapshots", "notification_states", "attachments",
] as const;

/** Colunas de chave estrangeira por tabela, usadas para remapear IDs na restauração. */
const FK_COLUMNS: Record<string, string[]> = {
  cards: ["account_id"],
  recurrences: ["category_id", "account_id", "card_id"],
  recurrence_price_changes: ["recurrence_id"],
  debts: ["account_id", "category_id"],
  imports: ["account_id"],
  investment_movements: ["investment_id", "account_id"],
  transactions: ["account_id", "to_account_id", "card_id", "category_id", "recurrence_id", "debt_id", "investment_movement_id", "import_id"],
  card_purchases: ["card_id", "category_id", "recurrence_id", "import_id"],
  card_installments: ["purchase_id", "card_id"],
  budgets: ["category_id"],
  goals: ["linked_id"],
  goal_contributions: ["goal_id"],
  valuations: ["entity_id"],
  attachments: ["transaction_id", "card_purchase_id"],
};

export async function exportBackup(db: Db, user: UserInfo) {
  const out: Record<string, unknown> = { app: "RA Invest", version: 1, exported_at: new Date().toISOString(), user: { name: user.name, email: user.email, settings: user.settings } };
  for (const t of BACKUP_TABLES) {
    const sql = t === "attachments" ? `SELECT id, transaction_id, card_purchase_id, filename, mime, size, encode(data, 'base64') AS data, created_at FROM attachments WHERE user_id = $1` : `SELECT * FROM ${t} WHERE user_id = $1`;
    const { rows } = await db.query<Row>(sql, [user.id]);
    out[t] = rows.map(({ user_id: _u, ...rest }) => rest);
  }
  return out;
}

export async function restoreBackup(db: Db, userId: string, backup: Record<string, unknown>) {
  if (!backup || backup.app !== "RA Invest" || typeof backup !== "object") throw new ApiError(422, "Arquivo de backup inválido");
  return db.tx(async (q) => {
    // apaga os dados atuais do usuário (ordem reversa por dependência)
    for (const t of [...BACKUP_TABLES].reverse()) await q.query(`DELETE FROM ${t} WHERE user_id = $1`, [userId]);
    const idMap = new Map<string, string>();
    const { rows: ids } = await q.query<{ id: string }>(`SELECT gen_random_uuid() AS id FROM generate_series(1, $1)`, [
      BACKUP_TABLES.reduce((s, t) => s + (Array.isArray(backup[t]) ? (backup[t] as unknown[]).length : 0), 0) + 1,
    ]);
    let n = 0;
    const newId = (old: unknown) => {
      if (typeof old !== "string") return old;
      if (!idMap.has(old)) idMap.set(old, ids[n++].id);
      return idMap.get(old)!;
    };
    // primeiro, cria o mapa de todos os IDs
    for (const t of BACKUP_TABLES) for (const r of (backup[t] as Row[] | undefined) ?? []) if (r.id) newId(r.id);
    let restored = 0;
    for (const t of BACKUP_TABLES) {
      const rows = (backup[t] as Row[] | undefined) ?? [];
      const { rows: colRows } = await q.query<{ column_name: string }>(`SELECT column_name FROM information_schema.columns WHERE table_name = $1`, [t]);
      const allowed = new Set(colRows.map((c) => c.column_name));
      for (const raw of rows) {
        const r: Row = {};
        for (const [k, v] of Object.entries(raw)) if (allowed.has(k) && k !== "user_id") r[k] = v;
        if (r.id) r.id = newId(r.id);
        for (const fk of FK_COLUMNS[t] ?? []) if (r[fk]) r[fk] = idMap.get(r[fk] as string) ?? null;
        r.user_id = userId;
        if (t === "attachments" && typeof r.data === "string") r.data = Buffer.from(r.data, "base64");
        await insert(q, t, r);
        restored++;
      }
    }
    const settings = (backup.user as { settings?: unknown } | undefined)?.settings;
    if (settings && typeof settings === "object") await q.query(`UPDATE users SET settings = $2 WHERE id = $1`, [userId, JSON.stringify(settings)]);
    return { restored };
  });
}

export { invoiceKeyForPurchase };
