import { describe, it, expect, beforeAll } from "vitest";
import { createTestDb, type Db } from "@/lib/server/db";
import { createResource, updateResource, deleteResource, payTransaction, payInvoice, refundPurchase, anticipateDebt, loadData, restoreBackup, exportBackup, commitImport, undoImport } from "@/lib/server/services";
import { createEngine } from "@/lib/finance/engine";
import { seedUser, mergeSettings } from "@/lib/server/auth";
import type { UserInfo } from "@/lib/types";

let db: Db;
let user: UserInfo;
let other: UserInfo;
const TODAY = "2026-12-07";

async function mkUser(email: string): Promise<UserInfo> {
  const { rows } = await db.query<{ id: string; created_at: string }>(`INSERT INTO users(email, name, password_hash) VALUES ($1,'T','x') RETURNING id, created_at`, [email]);
  await db.tx((q) => seedUser(q, rows[0].id));
  return { id: rows[0].id, email, name: "T", settings: mergeSettings({}), created_at: rows[0].created_at };
}
const engine = async (u = user) => createEngine(await loadData(db, u, TODAY));

beforeAll(async () => {
  db = await createTestDb();
  user = await mkUser("a@test.com");
  other = await mkUser("b@test.com");
});

describe("serviços financeiros (PostgreSQL)", () => {
  let A: string, B: string, cardId: string;

  it("cria contas e transfere sem gerar receita/despesa", async () => {
    A = (await createResource(db, user.id, "accounts", { name: "Corrente", type: "checking", initial_balance: 100000 })).id as string;
    B = (await createResource(db, user.id, "accounts", { name: "Poupança", type: "savings", initial_balance: 0 })).id as string;
    await createResource(db, user.id, "transactions", { kind: "transfer", description: "Reserva", amount: 30000, status: "paid", date: TODAY, account_id: A, to_account_id: B });
    const e = await engine();
    expect(e.balances.get(A)).toBe(70000);
    expect(e.balances.get(B)).toBe(30000);
    expect(e.totalBalance).toBe(100000);
    expect(e.current.income).toBe(0);
    expect(e.current.expense).toBe(0);
  });

  it("pendente não altera saldo; baixa parcial e total atualizam", async () => {
    const t = await createResource(db, user.id, "transactions", { kind: "expense", description: "Aluguel", amount: 20000, status: "pending", date: TODAY, due_date: TODAY });
    expect((await engine()).balances.get(A)).toBe(70000);
    await payTransaction(db, user.id, { id: t.id, amount: 5000, account_id: A, paid_date: TODAY });
    expect((await engine()).balances.get(A)).toBe(65000);
    await expect(payTransaction(db, user.id, { id: t.id, amount: 20000, account_id: A, paid_date: TODAY })).rejects.toThrow();
    await payTransaction(db, user.id, { id: t.id, amount: 15000, account_id: A, paid_date: TODAY });
    const e = await engine();
    expect(e.balances.get(A)).toBe(50000);
    expect(e.current.expense).toBe(20000);
    // excluir recalcula
    await deleteResource(db, user.id, "transactions", t.id as string);
    expect((await engine()).balances.get(A)).toBe(70000);
  });

  it("compra parcelada no cartão + pagamento de fatura não duplica despesa", async () => {
    cardId = (await createResource(db, user.id, "cards", { name: "Visa", limit_amount: 500000, closing_day: 5, due_day: 12, account_id: A })).id as string;
    await createResource(db, user.id, "card_purchases", { card_id: cardId, description: "Notebook", amount: 300000, installments: 3, purchase_date: "2026-11-20" });
    let e = await engine();
    const s = e.cards[0];
    expect(s.used).toBe(300000);
    const dec = s.invoices.find((i) => i.key === "2026-12")!;
    expect(dec.total).toBe(100000);
    expect(e.current.expense).toBe(100000);
    await payInvoice(db, user.id, { card_id: cardId, invoice_month: "2026-12", amount: 100000, account_id: A, paid_date: TODAY });
    await expect(payInvoice(db, user.id, { card_id: cardId, invoice_month: "2026-12", amount: 1, account_id: A, paid_date: TODAY })).rejects.toThrow();
    e = await engine();
    expect(e.current.expense).toBe(100000); // inalterado
    expect(e.balances.get(A)).toBe(-30000);
    expect(e.cards[0].used).toBe(200000);
  });

  it("estorno remove parcelas futuras", async () => {
    const p = await createResource(db, user.id, "card_purchases", { card_id: cardId, description: "Fone", amount: 60000, installments: 2, purchase_date: TODAY });
    expect((await engine()).cards[0].used).toBe(260000);
    await refundPurchase(db, user.id, { purchase_id: p.id }, TODAY);
    expect((await engine()).cards[0].used).toBe(200000);
  });

  it("aporte de investimento sai da conta sem ser despesa", async () => {
    const inv = await createResource(db, user.id, "investments", { name: "CDB X", type: "cdb", valuation_mode: "manual" });
    const mv = await createResource(db, user.id, "investment_movements", { investment_id: inv.id, kind: "buy", date: TODAY, amount: 20000, account_id: B });
    let e = await engine();
    expect(e.balances.get(B)).toBe(10000);
    expect(e.totalInvested).toBe(20000);
    expect(e.current.expense).toBe(100000);
    await createResource(db, user.id, "valuations", { entity: "investment", entity_id: inv.id, date: TODAY, value: 20500 });
    e = await engine();
    expect(e.totalInvested).toBe(20500);
    await deleteResource(db, user.id, "investment_movements", mv.id as string);
    expect((await engine()).balances.get(B)).toBe(30000);
  });

  it("dívida gera parcelas e quitação antecipada usa valor presente", async () => {
    const d = await createResource(db, user.id, "debts", { name: "Empréstimo", type: "loan", original_amount: 120000, interest_rate: 2, system: "price", installments: 12, first_due_date: "2027-01-07", account_id: A });
    let e = await engine();
    const st = e.debts.find((x) => x.debt.id === d.id)!;
    expect(st.installments).toHaveLength(12);
    expect(st.outstanding).toBe(120000);
    await anticipateDebt(db, user.id, { debt_id: d.id, installment_ids: st.installments.map((t) => t.id), account_id: A, paid_date: TODAY, use_discount: true }, TODAY);
    e = await engine();
    const after = e.debts.find((x) => x.debt.id === d.id)!;
    expect(after.outstanding).toBe(0);
    expect(after.debt.status).toBe("settled");
    expect(after.paidAmount).toBeLessThan(st.totalCost);
  });

  it("recorrência gera pendências idempotentes", async () => {
    await createResource(db, user.id, "recurrences", { kind: "income", description: "Salário", amount: 800000, frequency: "monthly", start_date: "2026-12-05", account_id: A });
    await loadData(db, user, TODAY);
    const data = await loadData(db, user, TODAY);
    const sal = data.transactions.filter((t) => t.description === "Salário");
    expect(sal.map((t) => t.date).sort()).toEqual(["2026-12-05", "2027-01-05"]);
    expect(sal.every((t) => t.status === "pending")).toBe(true);
  });

  it("isola dados entre usuários", async () => {
    const e = await engine(other);
    expect(e.data.accounts).toHaveLength(0);
    await expect(updateResource(db, other.id, "accounts", A, { name: "hack", type: "checking" })).rejects.toThrow();
    await expect(createResource(db, other.id, "transactions", { kind: "expense", description: "x", amount: 1, status: "paid", date: TODAY, account_id: A })).rejects.toThrow();
  });

  it("importa, desfaz e restaura backup", async () => {
    const base = (await engine()).current.expense;
    const imp = await commitImport(db, user.id, { filename: "e.csv", format: "csv", target: "account", account_id: A, skipped: 0, rows: [{ date: TODAY, description: "Mercado", amount: -5000, category_id: null }] });
    expect((await engine()).current.expense).toBe(base + 5000);
    await undoImport(db, user.id, imp.id as string);
    const before = await engine();
    const backup = await exportBackup(db, user);
    await restoreBackup(db, other.id, JSON.parse(JSON.stringify(backup)));
    const restored = await engine(other);
    expect(restored.netWorth).toBe(before.netWorth);
    expect(restored.data.transactions.length).toBe(before.data.transactions.length);
  });
});
