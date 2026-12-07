"use client";

import * as React from "react";
import { toast } from "sonner";
import { FileText, FileSpreadsheet, FileDown } from "lucide-react";
import { useFinance } from "@/components/providers";
import { PageHeader, Card, Button, Select, Input, Field, EmptyState, cn } from "@/components/ui";
import { exportCSV, exportPDF, exportXLSX, type ReportTable } from "@/lib/client/export";
import { addMonthsToKey, endOfMonth, formatDate, monthKey, monthLabel, monthRange, startOfMonth } from "@/lib/dates";
import { formatMoney, formatPercent } from "@/lib/money";
import { TX_KIND_LABEL, TX_STATUS_LABEL, PAYMENT_METHOD_LABEL, DEBT_TYPE_LABEL } from "@/lib/labels";
import { INVESTMENT_TYPE_LABEL } from "@/lib/finance/investments";
import { budgetRows } from "@/lib/finance/planning";
import type { Engine } from "@/lib/finance/engine";

const REPORTS = {
  statement: "Extrato financeiro",
  monthly: "Relatório mensal",
  annual: "Relatório anual",
  cashflow: "Fluxo de caixa",
  networth: "Evolução patrimonial",
  categories: "Gastos por categoria",
  income: "Receitas por origem",
  compare: "Comparação entre meses",
  investments: "Relatório de investimentos",
  debts: "Relatório de endividamento",
  budget: "Relatório de orçamento",
  payments: "Histórico de pagamentos",
} as const;
type ReportId = keyof typeof REPORTS;

interface Filters { from: string; to: string; account: string; category: string; method: string }

function build(id: ReportId, e: Engine, f: Filters): ReportTable {
  const { data } = e;
  const inRange = (d: string) => d >= f.from && d <= f.to;
  const monthsInRange = monthRange(monthKey(f.from), monthKey(f.to));
  const entryOk = (x: { accountId: string | null; cardId: string | null; categoryId: string | null; paymentMethod: string }) =>
    (!f.account || x.accountId === f.account || x.cardId === f.account) && (!f.category || x.categoryId === f.category) && (!f.method || x.paymentMethod === f.method);
  const sub = `Período: ${formatDate(f.from)} a ${formatDate(f.to)}`;
  switch (id) {
    case "statement": {
      const rows: (string | number)[][] = [];
      for (const t of data.transactions) {
        const d = t.paid_date ?? t.due_date ?? t.date;
        if (!inRange(d)) continue;
        if (f.account && t.account_id !== f.account && t.to_account_id !== f.account) continue;
        if (f.category && t.category_id !== f.category) continue;
        if (f.method && t.payment_method !== f.method) continue;
        const sign = ["income", "invest_income", "invest_withdrawal"].includes(t.kind) ? 1 : t.kind === "transfer" ? 0 : -1;
        rows.push([formatDate(d), t.description, TX_KIND_LABEL[t.kind], e.categoryName(t.category_id), t.kind === "transfer" ? `${e.accountName(t.account_id)} → ${e.accountName(t.to_account_id)}` : e.accountName(t.account_id), TX_STATUS_LABEL[t.status], sign === 0 ? t.amount : sign * t.amount]);
      }
      for (const p of data.cardPurchases) {
        if (!inRange(p.purchase_date) || (f.account && p.card_id !== f.account) || (f.category && p.category_id !== f.category) || (f.method && f.method !== "credit_card")) continue;
        rows.push([formatDate(p.purchase_date), `${p.description}${p.installments > 1 ? ` (${p.installments}x)` : ""}`, "Compra no cartão", e.categoryName(p.category_id), `Cartão ${e.cardName(p.card_id)}`, p.status === "refunded" ? "Estornada" : "Ativa", -p.amount]);
      }
      rows.sort((a, b) => String(a[0]).split("/").reverse().join("").localeCompare(String(b[0]).split("/").reverse().join("")));
      return { title: REPORTS.statement, subtitle: sub, columns: ["Data", "Descrição", "Tipo", "Categoria", "Conta / cartão", "Status", "Valor"], rows, moneyCols: [6] };
    }
    case "monthly": case "categories": case "income": {
      const kind = id === "income" ? "income" : "expense";
      const map = new Map<string | null, number>();
      for (const x of e.entries) if (x.kind === kind && x.realized && inRange(x.date) && entryOk(x)) map.set(x.categoryId, (map.get(x.categoryId) ?? 0) + x.amount);
      const total = [...map.values()].reduce((s, v) => s + v, 0);
      const rows = [...map.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => [e.categoryName(c), v, total ? formatPercent((v / total) * 100) : "—"] as (string | number)[]);
      if (id === "monthly") {
        const inc = e.entries.filter((x) => x.kind === "income" && x.realized && inRange(x.date) && entryOk(x)).reduce((s, x) => s + x.amount, 0);
        return { title: REPORTS.monthly, subtitle: sub, columns: ["Item", "Valor", "Participação"], rows: [["Receitas realizadas", inc, ""], ["Despesas realizadas", total, ""], ["Resultado", inc - total, ""], ["Taxa de economia", inc ? formatPercent(((inc - total) / inc) * 100) : "—", ""], ["", "", ""], ...rows.map((r) => [`Despesa · ${r[0]}`, r[1], r[2]])], moneyCols: [1] };
      }
      return { title: REPORTS[id], subtitle: sub, columns: ["Categoria", "Valor", "Participação"], rows: [...rows, ["Total", total, "100%"]], moneyCols: [1] };
    }
    case "annual": {
      const months = monthRange(addMonthsToKey(e.currentMonth, -11), e.currentMonth);
      return { title: REPORTS.annual, subtitle: `${monthLabel(months[0])} a ${monthLabel(months[11])}`, columns: ["Mês", "Receitas", "Despesas", "Resultado", "Fixas", "Variáveis", "Taxa de economia"], moneyCols: [1, 2, 3, 4, 5],
        rows: months.map((m) => { const s = e.monthStats(m); return [monthLabel(m), s.income, s.expense, s.result, s.fixed, s.variable, s.income ? formatPercent(s.savingsRate) : "—"]; }) };
    }
    case "cashflow":
      return { title: REPORTS.cashflow, subtitle: sub, columns: ["Mês", "Entradas", "Saídas", "Saldo do mês"], moneyCols: [1, 2, 3], rows: e.cashFlow(monthsInRange).map((r) => [monthLabel(r.month), r.inflow, r.outflow, r.net]) };
    case "networth":
      return { title: REPORTS.networth, subtitle: "Últimos 24 meses (* estimado)", columns: ["Mês", "Ativos", "Passivos", "Patrimônio líquido"], moneyCols: [1, 2, 3], rows: e.netWorthHistory(24).map((r) => [monthLabel(r.month) + (r.estimated ? " *" : ""), r.assets, r.liabilities, r.net]) };
    case "compare": {
      const months = monthRange(addMonthsToKey(monthKey(f.to), -5), monthKey(f.to));
      const cats = [...new Set(months.flatMap((m) => [...e.monthStats(m).byCategory.keys()]))];
      return { title: REPORTS.compare, subtitle: `${monthLabel(months[0])} a ${monthLabel(months[5])}`, columns: ["Categoria", ...months.map((m) => monthLabel(m, true))], moneyCols: months.map((_, i) => i + 1),
        rows: [...cats.map((c) => [e.categoryName(c), ...months.map((m) => e.monthStats(m).byCategory.get(c) ?? 0)]), ["Total de despesas", ...months.map((m) => e.monthStats(m).expense)], ["Total de receitas", ...months.map((m) => e.monthStats(m).income)]] };
    }
    case "investments":
      return { title: REPORTS.investments, subtitle: `Posição em ${formatDate(e.today)}`, columns: ["Ativo", "Tipo", "Instituição", "Quantidade", "Aplicado", "Valor atual", "Resultado", "Rentab.", "Proventos"], moneyCols: [4, 5, 6, 8],
        rows: e.positions.filter((p) => p.investment.active).map((p) => [p.investment.ticker || p.investment.name, INVESTMENT_TYPE_LABEL[p.investment.type], p.investment.institution, p.investment.valuation_mode === "quantity" ? p.quantity.toLocaleString("pt-BR") : "—", p.costBasis, p.currentValue, p.profit, formatPercent(p.profitPct, 2), p.income]) };
    case "debts":
      return { title: REPORTS.debts, subtitle: `Posição em ${formatDate(e.today)}`, columns: ["Dívida", "Tipo", "Valor original", "Saldo devedor", "Taxa a.m.", "Pagas", "Restantes", "Próx. vencimento", "Custo total"], moneyCols: [2, 3, 8],
        rows: [...e.debts.map((d) => [d.debt.name, DEBT_TYPE_LABEL[d.debt.type], d.debt.original_amount, d.outstanding, formatPercent(d.debt.interest_rate, 2), d.paidCount, d.remainingCount, d.nextDue ? formatDate(d.nextDue.due_date) : "—", d.totalCost]),
          ...e.cards.filter((c) => c.used > 0).map((c) => [`Cartão ${c.card.name}`, "Cartão de crédito", "", c.used, "—", "", "", c.openInvoice ? formatDate(c.openInvoice.due) : "—", ""])] };
    case "budget": {
      const m = monthKey(f.to);
      return { title: REPORTS.budget, subtitle: monthLabel(m), columns: ["Categoria", "Planejado", "Utilizado", "Restante", "% consumido", "Projeção"], moneyCols: [1, 2, 3, 5],
        rows: budgetRows(e, m).map((r) => [e.categoryName(r.categoryId), r.planned, r.used, r.remaining, formatPercent(r.pct), r.projected]) };
    }
    case "payments": {
      const rows = data.transactions
        .filter((t) => (t.status === "paid" || t.status === "partial") && t.paid_date && inRange(t.paid_date) && ["expense", "debt_payment", "card_payment"].includes(t.kind))
        .filter((t) => (!f.account || t.account_id === f.account) && (!f.category || t.category_id === f.category) && (!f.method || t.payment_method === f.method))
        .sort((a, b) => (a.paid_date! < b.paid_date! ? -1 : 1))
        .map((t) => [formatDate(t.paid_date), t.description, TX_KIND_LABEL[t.kind], e.accountName(t.account_id), PAYMENT_METHOD_LABEL[t.payment_method] ?? t.payment_method, t.due_date ? formatDate(t.due_date) : "—", t.paid_amount]);
      return { title: REPORTS.payments, subtitle: sub, columns: ["Pago em", "Descrição", "Tipo", "Conta", "Forma", "Vencimento", "Valor pago"], rows, moneyCols: [6] };
    }
  }
}

export default function ReportsPage() {
  const { data, engine } = useFinance();
  const [id, setId] = React.useState<ReportId>("statement");
  const [f, setF] = React.useState<Filters>({ from: startOfMonth(engine.currentMonth), to: endOfMonth(engine.currentMonth), account: "", category: "", method: "" });
  const [busy, setBusy] = React.useState<string | null>(null);
  const table = React.useMemo(() => build(id, engine, f), [id, engine, f]);
  const preset = (n: number) => setF((s) => ({ ...s, from: startOfMonth(addMonthsToKey(engine.currentMonth, -(n - 1))), to: endOfMonth(engine.currentMonth) }));
  const run = async (kind: string, fn: (t: ReportTable) => unknown) => { setBusy(kind); try { await fn(table); } catch (e) { toast.error("Falha ao exportar: " + (e as Error).message); } finally { setBusy(null); } };

  return (
    <>
      <PageHeader title="Relatórios" description="Filtros por período, conta, categoria e forma de pagamento. Exportação em PDF, Excel e CSV."
        actions={<>
          <Button variant="secondary" size="sm" loading={busy === "pdf"} onClick={() => run("pdf", exportPDF)} disabled={!table.rows.length}><FileText className="size-4" /> PDF</Button>
          <Button variant="secondary" size="sm" loading={busy === "xlsx"} onClick={() => run("xlsx", exportXLSX)} disabled={!table.rows.length}><FileSpreadsheet className="size-4" /> Excel</Button>
          <Button variant="secondary" size="sm" onClick={() => run("csv", exportCSV)} disabled={!table.rows.length}><FileDown className="size-4" /> CSV</Button>
        </>} />
      <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
        <Card className="p-2 h-fit">
          <nav aria-label="Tipos de relatório">
            {(Object.keys(REPORTS) as ReportId[]).map((k) => (
              <button key={k} onClick={() => setId(k)} className={cn("w-full text-left rounded-lg px-3 py-2 text-sm", id === k ? "bg-brand-soft text-fg font-medium" : "text-fg-2 hover:bg-surface-2")}>{REPORTS[k]}</button>
            ))}
          </nav>
        </Card>
        <div className="min-w-0 space-y-4">
          <Card className="p-4">
            <div className="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-6 items-end">
              <Field label="De"><Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
              <Field label="Até"><Input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
              <Field label="Conta / cartão"><Select value={f.account} onChange={(e) => setF({ ...f, account: e.target.value })}><option value="">Todas</option>{data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}{data.cards.map((c) => <option key={c.id} value={c.id}>Cartão {c.name}</option>)}</Select></Field>
              <Field label="Categoria"><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="">Todas</option>{data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.kind === "income" ? " (receita)" : ""}</option>)}</Select></Field>
              <Field label="Forma de pagamento"><Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option value="">Todas</option>{Object.entries(PAYMENT_METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Atalhos"><Select value="" onChange={(e) => e.target.value && preset(Number(e.target.value))}><option value="">Selecionar…</option><option value="1">Mês atual</option><option value="3">Últimos 3 meses</option><option value="6">Últimos 6 meses</option><option value="12">Últimos 12 meses</option></Select></Field>
            </div>
          </Card>
          <Card className="overflow-hidden">
            <div className="px-5 pt-4 pb-3 border-b border-border"><h2 className="font-semibold">{table.title}</h2>{table.subtitle && <p className="text-xs text-fg-3">{table.subtitle}</p>}</div>
            {table.rows.length === 0 ? <EmptyState title="Sem dados para os filtros selecionados" /> : (
              <div className="overflow-auto max-h-[640px] scroll-thin">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-surface z-10"><tr className="border-b border-border">{table.columns.map((c, i) => <th key={c + i} className={cn("py-2 px-3 text-xs font-medium text-fg-3 whitespace-nowrap", table.moneyCols?.includes(i) ? "text-right" : "text-left")}>{c}</th>)}</tr></thead>
                  <tbody>{table.rows.map((r, i) => (
                    <tr key={i} className="border-b border-border/60 hover:bg-surface-2/40">{r.map((v, j) => <td key={j} className={cn("py-2 px-3 whitespace-nowrap", table.moneyCols?.includes(j) && "text-right num money-value", table.moneyCols?.includes(j) && typeof v === "number" && v < 0 && "text-negative")}>{table.moneyCols?.includes(j) && typeof v === "number" ? formatMoney(v) : v}</td>)}</tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
