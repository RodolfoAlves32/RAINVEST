import { describe, it, expect } from "vitest";
import { parseMoney, splitInstallments, formatMoney } from "@/lib/money";
import { addMonths, parseBRDate, formatDate, todayISO } from "@/lib/dates";
import { invoiceKeyForPurchase, invoiceDates, planInstallments, buildInvoices, cardSummary, planRefund, planAnticipation } from "@/lib/finance/cards";
import { buildSchedule, presentValue } from "@/lib/finance/debts";
import { accountBalances, flowEntries } from "@/lib/finance/ledger";
import { computePosition } from "@/lib/finance/investments";
import { nextOccurrence, monthlyEquivalent } from "@/lib/finance/recurrence";
import { compoundGrowth, effectiveMonthlyRate, fixedIncome, regressiveIncomeTaxRate, requiredMonthly } from "@/lib/finance/simulators";
import { parseOFX, findDuplicate, applyMapping, guessMapping } from "@/lib/importers";
import type { Account, Card, CardInstallment, CardPurchase, Investment, Transaction } from "@/lib/types";

const tx = (p: Partial<Transaction>): Transaction => ({
  id: crypto.randomUUID(), kind: "expense", description: "x", amount: 1000, paid_amount: 0, status: "pending", date: "2026-12-01",
  due_date: null, paid_date: null, account_id: "A", to_account_id: null, card_id: null, invoice_month: null, category_id: null,
  subcategory: "", payment_method: "", fixed: false, essential: false, notes: "", recurrence_id: null, debt_id: null,
  installment_number: null, installment_total: null, principal: null, interest: null, investment_movement_id: null,
  import_id: null, external_id: null, created_at: "", ...p,
});
const acc = (id: string, initial = 0): Account => ({ id, name: id, institution: "", type: "checking", initial_balance: initial, color: "#000000", icon: "", active: true, include_in_total: true, created_at: "" });
const card: Card = { id: "C", name: "Cartão", institution: "", brand: "visa", limit_amount: 500000, closing_day: 5, due_day: 12, account_id: "A", color: "#000000", active: true };

describe("dinheiro", () => {
  it("converte formatos brasileiros para centavos", () => {
    expect(parseMoney("1.234,56")).toBe(123456);
    expect(parseMoney("R$ 10")).toBe(1000);
    expect(parseMoney("1234.5")).toBe(123450);
    expect(parseMoney("-45,90")).toBe(-4590);
    expect(parseMoney("1.234")).toBe(123400);
    expect(parseMoney("abc")).toBeNull();
  });
  it("divide parcelas sem perder centavos", () => {
    const p = splitInstallments(10000, 3);
    expect(p).toEqual([3334, 3333, 3333]);
    expect(p.reduce((a, b) => a + b, 0)).toBe(10000);
  });
  it("formata em BRL", () => expect(formatMoney(123456)).toBe("R$ 1.234,56"));
});

describe("datas", () => {
  it("soma meses preservando fim de mês", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-01-31", 2, 31)).toBe("2026-03-31");
  });
  it("converte DD/MM/AAAA", () => {
    expect(parseBRDate("07/12/2026")).toBe("2026-12-07");
    expect(formatDate("2026-12-07")).toBe("07/12/2026");
    expect(parseBRDate("31/02/2026")).toBeNull();
  });
  it("calcula hoje no fuso de São Paulo", () => {
    expect(todayISO("America/Sao_Paulo", new Date("2026-12-08T02:00:00Z"))).toBe("2026-12-07");
  });
});

describe("cartão de crédito", () => {
  it("respeita o fechamento ao definir a fatura", () => {
    expect(invoiceKeyForPurchase("2026-12-04", card)).toBe("2026-12");
    expect(invoiceKeyForPurchase("2026-12-05", card)).toBe("2027-01");
    const c2 = { closing_day: 28, due_day: 5 };
    expect(invoiceKeyForPurchase("2026-12-10", c2)).toBe("2027-01");
    expect(invoiceDates("2027-01", c2)).toEqual({ closing: "2026-12-28", due: "2027-01-05" });
  });
  it("distribui parcelas nas faturas seguintes", () => {
    const plan = planInstallments(30000, 3, "2026-12-20", card);
    expect(plan.map((p) => p.invoice_month)).toEqual(["2027-01", "2027-02", "2027-03"]);
    expect(plan.reduce((s, p) => s + p.amount, 0)).toBe(30000);
  });
  it("limite usado = compras − pagamentos; pagamento não é despesa", () => {
    const purchase: CardPurchase = { id: "P", card_id: "C", description: "TV", amount: 30000, installments: 3, purchase_date: "2026-11-20", category_id: null, subcategory: "", fixed: false, essential: false, status: "active", refunded_at: null, recurrence_id: null, import_id: null, notes: "", created_at: "" };
    const inst: CardInstallment[] = planInstallments(30000, 3, "2026-11-20", card).map((p, i) => ({ id: `I${i}`, purchase_id: "P", card_id: "C", kind: "installment", status: "active", anticipated: false, original_invoice_month: null, ...p }));
    const pay = tx({ kind: "card_payment", card_id: "C", invoice_month: "2026-12", amount: 10000, paid_amount: 10000, status: "paid", paid_date: "2026-12-10" });
    const s = cardSummary(card, inst, [pay], "2026-12-15");
    expect(s.used).toBe(20000);
    expect(s.available).toBe(480000);
    const inv = buildInvoices(card, inst, [pay], "2026-12-15").find((i) => i.key === "2026-12")!;
    expect(inv.status).toBe("paid");
    const entries = flowEntries([pay], [purchase], inst, [card], "2026-12");
    expect(entries.filter((e) => e.kind === "expense").reduce((s, e) => s + e.amount, 0)).toBe(30000); // só as parcelas
    expect(entries.some((e) => e.id === pay.id)).toBe(false);
    const bal = accountBalances([acc("A", 50000)], [pay]);
    expect(bal.get("A")).toBe(40000);
  });
  it("estorno cancela parcelas futuras e credita parcelas já faturadas", () => {
    const purchase = { id: "P" } as CardPurchase;
    const inst = planInstallments(30000, 3, "2026-10-20", card).map((p, i) => ({ id: `I${i}`, purchase_id: "P", card_id: "C", kind: "installment" as const, status: "active" as const, anticipated: false, original_invoice_month: null, ...p }));
    const r = planRefund(purchase, inst, card, "2026-12-15");
    expect(r.cancelIds).toEqual(["I2"]);
    expect(r.creditAmount).toBe(20000);
  });

  it("antecipação move apenas parcelas futuras para a fatura aberta", () => {
    const inst = planInstallments(60000, 6, "2026-12-10", card).map((p, i) => ({ id: `I${i}`, purchase_id: "P", card_id: "C", kind: "installment" as const, status: "active" as const, anticipated: false, original_invoice_month: null, ...p }));
    // hoje 15/12 (após fechamento do dia 5): fatura aberta = 2027-01, que já contém a 1ª parcela
    const r = planAnticipation(inst, inst.map((i) => i.id), card, "2026-12-15");
    expect(r.targetInvoice).toBe("2027-01");
    expect(r.moveIds).toEqual(["I1", "I2", "I3", "I4", "I5"]);
    expect(r.total).toBe(50000);
  });
});

describe("saldos", () => {
  it("transferência não altera o total e pendente não altera saldo", () => {
    const t = [
      tx({ kind: "transfer", account_id: "A", to_account_id: "B", amount: 5000, paid_amount: 5000, status: "paid" }),
      tx({ kind: "expense", amount: 2000, status: "pending" }),
      tx({ kind: "income", amount: 9000, paid_amount: 3000, status: "partial", paid_date: "2026-12-02" }),
    ];
    const b = accountBalances([acc("A", 10000), acc("B")], t);
    expect(b.get("A")).toBe(8000);
    expect(b.get("B")).toBe(5000);
    const e = flowEntries(t, [], [], [], "2026-12");
    expect(e.filter((x) => x.kind === "income" && x.realized).reduce((s, x) => s + x.amount, 0)).toBe(3000);
    expect(e.some((x) => x.txKind === "transfer")).toBe(false);
  });
});

describe("dívidas", () => {
  it("Price zera o saldo e tem parcelas iguais", () => {
    const s = buildSchedule(1000000, 1, 12, "price", "2027-01-10");
    expect(s[s.length - 1].balance).toBe(0);
    expect(s.reduce((a, r) => a + r.principal, 0)).toBe(1000000);
    expect(Math.abs(s[0].amount - s[5].amount)).toBeLessThanOrEqual(1);
    expect(s[0].amount).toBe(88849);
  });
  it("SAC tem amortização constante e parcelas decrescentes", () => {
    const s = buildSchedule(1200000, 1, 12, "sac", "2027-01-10");
    expect(s[0].principal).toBe(100000);
    expect(s[0].amount).toBeGreaterThan(s[11].amount);
    expect(s[11].balance).toBe(0);
  });
  it("valor presente desconta juros futuros", () => {
    expect(presentValue(10000, 1, "2026-12-07", "2027-12-07")).toBeLessThan(10000);
    expect(presentValue(10000, 0, "2026-12-07", "2027-12-07")).toBe(10000);
  });
});

describe("investimentos", () => {
  it("custo médio e ganho realizado", () => {
    const inv: Investment = { id: "V", name: "ITSA4", ticker: "ITSA4", type: "stock", institution: "", liquidity: "d2", acquisition_date: null, maturity_date: null, valuation_mode: "quantity", current_price: 1200, current_value: null, value_updated_at: null, price_source: "manual", active: true, notes: "" };
    const mv = [
      { id: "1", investment_id: "V", kind: "buy" as const, date: "2026-01-01", quantity: 100, amount: 100000, account_id: null, notes: "" },
      { id: "2", investment_id: "V", kind: "buy" as const, date: "2026-02-01", quantity: 100, amount: 120000, account_id: null, notes: "" },
      { id: "3", investment_id: "V", kind: "sell" as const, date: "2026-03-01", quantity: 50, amount: 60000, account_id: null, notes: "" },
      { id: "4", investment_id: "V", kind: "income" as const, date: "2026-04-01", quantity: 0, amount: 1500, account_id: null, notes: "" },
    ];
    const p = computePosition(inv, mv);
    expect(p.quantity).toBe(150);
    expect(p.costBasis).toBe(165000);
    expect(p.realizedGain).toBe(5000);
    expect(p.currentValue).toBe(180000);
    expect(p.income).toBe(1500);
  });
});

describe("recorrências e simuladores", () => {
  it("calcula próximas datas e custo mensal", () => {
    expect(nextOccurrence("2026-01-31", "monthly", null, 31)).toBe("2026-02-28");
    expect(nextOccurrence("2026-01-01", "custom", 15)).toBe("2026-01-16");
    expect(monthlyEquivalent(12000, "annual", null)).toBe(1000);
  });
  it("juros compostos com aportes", () => {
    const r = compoundGrowth(100000, 10000, 1, 12);
    const last = r[r.length - 1];
    expect(last.contributed).toBe(220000);
    expect(last.balance).toBe(last.contributed + last.interest);
  });
  it("IR regressivo", () => {
    expect(regressiveIncomeTaxRate(100)).toBe(22.5);
    expect(regressiveIncomeTaxRate(800)).toBe(15);
    const f = fixedIncome(100000, 0, 12, 24, false);
    expect(f.taxRate).toBe(15);
    expect(f.netFinal).toBe(f.grossFinal - f.tax);
    expect(fixedIncome(100000, 0, 12, 24, true).tax).toBe(0);
  });
  it("renda fixa desconta IR regressivo só do rendimento", () => {
    const r = fixedIncome(100000, 0, 12, 24, false);
    expect(r.taxRate).toBe(15);
    expect(r.grossFinal - r.contributed).toBe(r.grossInterest);
    expect(r.tax).toBe(Math.round(r.grossInterest * 0.15));
    expect(fixedIncome(100000, 0, 12, 24, true).tax).toBe(0);
  });
  it("custo efetivo considera tarifas descontadas", () => {
    const s = buildSchedule(100000, 2, 12, "price", "2027-01-10");
    expect(effectiveMonthlyRate(100000, s.map((x) => x.amount))).toBeCloseTo(2, 2);
    expect(effectiveMonthlyRate(95000, s.map((x) => x.amount))).toBeGreaterThan(2.8);
  });
  it("aporte necessário", () => expect(requiredMonthly(0, 120000, 0, 12)).toBe(10000));
});

describe("importação", () => {
  it("lê OFX e detecta duplicidade por FITID", () => {
    const ofx = `<OFX><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261203120000<TRNAMT>-45.90<FITID>abc1<MEMO>PADARIA</STMTTRN></OFX>`;
    const rows = parseOFX(ofx);
    expect(rows[0]).toMatchObject({ date: "2026-12-03", amount: -4590, externalId: "abc1", description: "PADARIA" });
    expect(findDuplicate(rows[0], [tx({ external_id: "abc1" })])).toBeTruthy();
    expect(findDuplicate(rows[0], [tx({ amount: 4590, date: "2026-12-04", description: "Padaria" })])).toBeTruthy();
  });
  it("mapeia colunas de CSV", () => {
    const m = guessMapping(["Data", "Descrição", "Valor"]);
    const rows = applyMapping([{ Data: "03/12/2026", "Descrição": "Mercado", Valor: "-120,50" }], m);
    expect(rows[0]).toMatchObject({ date: "2026-12-03", amount: -12050, description: "Mercado" });
  });
});
