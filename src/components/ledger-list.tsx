"use client";

import * as React from "react";
import { toast } from "sonner";
import { Search, Copy, Pencil, Trash2, CheckCircle2, Undo2, CreditCard, Paperclip, ArrowLeftRight, FilterX } from "lucide-react";
import { useFinance } from "@/components/providers";
import { useForms } from "@/components/forms/form-host";
import { Card, Money, Badge, Input, Select, RowMenu, EmptyState, Button, useConfirm, cn } from "@/components/ui";
import { api, errorMessage } from "@/lib/client/api";
import { addMonthsToKey, endOfMonth, formatDate, monthLabel, startOfMonth, type ISODate, monthTitle } from "@/lib/dates";
import { TX_KIND_LABEL, statusLabel, statusTone, PAYMENT_METHOD_LABEL } from "@/lib/labels";
import type { CardPurchase, Transaction, TxKind } from "@/lib/types";

export interface LedgerRow {
  id: string;
  source: "tx" | "card";
  date: ISODate;
  description: string;
  kind: TxKind | "card_purchase";
  categoryId: string | null;
  where: string;
  amount: number; // com sinal: + entrada, − saída
  status: string;
  tx?: Transaction;
  purchase?: CardPurchase;
}

const SIGN: Record<string, number> = { income: 1, invest_income: 1, invest_withdrawal: 1, expense: -1, debt_payment: -1, card_payment: -1, invest_contribution: -1, transfer: 0, card_purchase: -1 };

export type LedgerScope = "all" | "income" | "expense";

export function LedgerList({ scope, initialPeriod = "month" }: { scope: LedgerScope; initialPeriod?: "month" | "all" }) {
  const { data, engine } = useFinance();
  const { open } = useForms();
  const confirm = useConfirm();
  const [month, setMonth] = React.useState(engine.currentMonth);
  const [period, setPeriod] = React.useState<"month" | "all" | "custom">(initialPeriod);
  const [from, setFrom] = React.useState(startOfMonth(engine.currentMonth));
  const [to, setTo] = React.useState(endOfMonth(engine.currentMonth));
  const [q, setQ] = React.useState("");
  const [account, setAccount] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [method, setMethod] = React.useState("");
  const [kind, setKind] = React.useState("");

  const rows: LedgerRow[] = React.useMemo(() => {
    const out: LedgerRow[] = [];
    for (const t of data.transactions) {
      const isInc = t.kind === "income" || t.kind === "invest_income";
      const isExp = t.kind === "expense" || t.kind === "debt_payment";
      if (scope === "income" && !isInc) continue;
      if (scope === "expense" && !isExp) continue;
      const where = t.kind === "transfer" ? `${engine.accountName(t.account_id)} → ${engine.accountName(t.to_account_id)}` : t.kind === "card_payment" ? `${engine.accountName(t.account_id)} → ${engine.cardName(t.card_id)}` : engine.accountName(t.account_id);
      out.push({ id: t.id, source: "tx", date: t.status === "paid" || t.status === "partial" ? (t.paid_date ?? t.date) : (t.due_date ?? t.date), description: t.description, kind: t.kind, categoryId: t.category_id, where, amount: SIGN[t.kind] * t.amount, status: t.status, tx: t });
    }
    if (scope !== "income") {
      for (const p of data.cardPurchases) {
        out.push({ id: p.id, source: "card", date: p.purchase_date, description: p.installments > 1 ? `${p.description} (${p.installments}x)` : p.description, kind: "card_purchase", categoryId: p.category_id, where: engine.cardName(p.card_id), amount: -p.amount, status: p.status, purchase: p });
      }
    }
    return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [data, engine, scope]);

  const range = period === "month" ? [startOfMonth(month), endOfMonth(month)] : period === "custom" ? [from, to] : ["0000-01-01", "9999-12-31"];
  const needle = q.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (r.date < range[0] || r.date > range[1]) return false;
    if (needle && !r.description.toLowerCase().includes(needle) && !(r.tx?.notes ?? r.purchase?.notes ?? "").toLowerCase().includes(needle) && !String(Math.abs(r.amount) / 100).includes(needle.replace(",", "."))) return false;
    if (account && r.tx?.account_id !== account && r.tx?.to_account_id !== account && r.purchase?.card_id !== account) return false;
    if (category && r.categoryId !== category) return false;
    if (status && r.status !== status) return false;
    if (kind && r.kind !== kind) return false;
    if (method && (r.source === "card" ? "credit_card" : r.tx?.payment_method) !== method) return false;
    return true;
  });

  const totalIn = filtered.filter((r) => r.amount > 0 && r.status !== "cancelled" && r.status !== "refunded").reduce((s, r) => s + r.amount, 0);
  const totalOut = filtered.filter((r) => r.amount < 0 && r.status !== "cancelled" && r.status !== "refunded").reduce((s, r) => s - r.amount, 0);
  const anyFilter = q || account || category || status || method || kind;

  async function remove(r: LedgerRow) {
    const label = r.source === "card" ? "a compra e todas as suas parcelas" : r.tx?.investment_movement_id ? "a movimentação de investimento vinculada" : "este lançamento";
    if (!(await confirm({ title: "Excluir lançamento?", description: <>Será excluído {label}. Os saldos e indicadores serão recalculados.</>, confirmLabel: "Excluir", danger: true }))) return;
    try {
      if (r.source === "card") await api.remove("card_purchases", r.id); else await api.remove("transactions", r.id);
      toast.success("Lançamento excluído");
    } catch (e) { toast.error(errorMessage(e)); }
  }

  function edit(r: LedgerRow) {
    if (r.source === "card") return open({ type: "cardPurchase", purchase: r.purchase });
    const t = r.tx!;
    if (t.kind === "transfer") return open({ type: "transfer", tx: t });
    if (t.kind === "income" || t.kind === "expense" || t.kind === "debt_payment") return open({ type: "transaction", tx: t });
    toast.info(t.kind === "card_payment" ? "Pagamentos de fatura podem ser excluídos e registrados novamente na página de cartões." : "Edite esta movimentação na página de Investimentos.");
  }

  function duplicate(r: LedgerRow) {
    if (r.source === "card") return open({ type: "cardPurchase", purchase: undefined, cardId: r.purchase!.card_id });
    const t = r.tx!;
    if (t.kind === "transfer") return open({ type: "transfer" });
    open({ type: "transaction", kind: t.kind === "income" ? "income" : "expense", defaults: { ...t, kind: t.kind === "income" ? "income" : "expense" } });
  }

  async function unpay(t: Transaction) {
    if (!(await confirm({ title: "Desfazer baixa?", description: "O lançamento volta a ficar pendente e o valor deixa de afetar o saldo da conta." }))) return;
    try { await api.action("unpay", { id: t.id }); toast.success("Baixa desfeita"); } catch (e) { toast.error(errorMessage(e)); }
  }

  const catOptions = data.categories.filter((c) => scope === "all" || c.kind === scope);

  return (
    <>
      <Card className="p-3 mb-4">
        <div className="flex flex-col lg:flex-row gap-2">
          <div className="flex gap-2 items-center flex-wrap">
            <Select value={period} onChange={(e) => setPeriod(e.target.value as never)} className="w-auto" aria-label="Período">
              <option value="month">Mês</option><option value="custom">Período</option><option value="all">Tudo</option>
            </Select>
            {period === "month" && (
              <div className="flex items-center gap-1">
                <Button variant="secondary" size="icon" onClick={() => setMonth(addMonthsToKey(month, -1))} aria-label="Mês anterior">‹</Button>
                <span className="w-36 text-center text-sm font-medium">{monthTitle(month)}</span>
                <Button variant="secondary" size="icon" onClick={() => setMonth(addMonthsToKey(month, 1))} aria-label="Próximo mês">›</Button>
              </div>
            )}
            {period === "custom" && <><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-auto" aria-label="De" /><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-auto" aria-label="Até" /></>}
          </div>
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-fg-3" />
            <Input placeholder="Pesquisar descrição, observação ou valor" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
          </div>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mt-2">
          <Select value={account} onChange={(e) => setAccount(e.target.value)} aria-label="Conta ou cartão">
            <option value="">Todas as contas</option>
            {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            {scope !== "income" && data.cards.map((c) => <option key={c.id} value={c.id}>Cartão {c.name}</option>)}
          </Select>
          <Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Categoria">
            <option value="">Todas as categorias</option>
            {catOptions.map((c) => <option key={c.id} value={c.id}>{c.name}{scope === "all" ? (c.kind === "income" ? " (receita)" : "") : ""}</option>)}
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            <option value="">Todos os status</option>
            <option value="paid">Pago / recebido</option><option value="pending">Pendente</option><option value="partial">Parcial</option><option value="scheduled">Agendado</option><option value="cancelled">Cancelado</option><option value="refunded">Estornado</option>
          </Select>
          <Select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Forma de pagamento">
            <option value="">Todas as formas</option>
            {Object.entries(PAYMENT_METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
          {scope === "all" ? (
            <Select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo">
              <option value="">Todos os tipos</option>
              {Object.entries(TX_KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              <option value="card_purchase">Compra no cartão</option>
            </Select>
          ) : <div className="hidden md:block" />}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 mt-3 px-1 text-sm">
          <span className="text-fg-3">{filtered.length} lançamento(s)</span>
          <div className="flex gap-4">
            {scope !== "expense" && <span>Entradas <Money value={totalIn} className="text-positive font-medium" /></span>}
            {scope !== "income" && <span>Saídas <Money value={totalOut} className="text-negative font-medium" /></span>}
            {anyFilter && <button className="flex items-center gap-1 text-fg-3 hover:text-fg" onClick={() => { setQ(""); setAccount(""); setCategory(""); setStatus(""); setMethod(""); setKind(""); }}><FilterX className="size-3.5" /> Limpar filtros</button>}
          </div>
        </div>
      </Card>

      <Card>
        {filtered.length === 0 ? (
          <EmptyState title="Nenhum lançamento encontrado" description={anyFilter ? "Ajuste os filtros ou o período." : "Use o botão “Novo” para registrar uma movimentação."}
            action={<Button onClick={() => open({ type: "transaction", kind: scope === "income" ? "income" : "expense" })}>Novo lançamento</Button>} />
        ) : (
          <ul className="divide-y divide-border">
            {filtered.slice(0, 500).map((r) => {
              const t = r.tx;
              const cancelled = r.status === "cancelled" || r.status === "refunded";
              const canPay = t && ["pending", "scheduled", "partial"].includes(t.status) && t.kind !== "transfer";
              return (
                <li key={`${r.source}:${r.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2/60 cursor-pointer" onClick={() => edit(r)}>
                  <div className="size-9 rounded-lg grid place-items-center shrink-0 border border-border" style={{ background: r.categoryId ? `${engine.categoryColor(r.categoryId)}1f` : undefined }}>
                    {r.source === "card" ? <CreditCard className="size-4 text-fg-2" /> : r.kind === "transfer" ? <ArrowLeftRight className="size-4 text-fg-2" /> : <span className="size-2.5 rounded-full" style={{ background: engine.categoryColor(r.categoryId) }} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-sm text-fg truncate", cancelled && "line-through text-fg-3")}>{r.description}</p>
                    <p className="text-xs text-fg-3 truncate">
                      {formatDate(r.date)} · {r.kind === "card_purchase" ? "Cartão" : TX_KIND_LABEL[r.kind]} · {r.where}{r.categoryId ? ` · ${engine.categoryName(r.categoryId)}` : ""}
                      {t?.installment_number ? ` · ${t.installment_number}/${t.installment_total}` : ""}
                    </p>
                  </div>
                  <div className="hidden sm:flex items-center gap-1.5">
                    {(t?.attachments_count ?? 0) > 0 && <Paperclip className="size-3.5 text-fg-3" aria-label="Possui comprovante" />}
                    {t?.fixed && <Badge>Fixa</Badge>}
                    {t ? <Badge tone={statusTone(t.status)}>{statusLabel(t.status, t.kind)}</Badge> : r.status === "refunded" ? <Badge>Estornada</Badge> : <Badge tone="info">{r.purchase!.installments > 1 ? "Parcelada" : "No cartão"}</Badge>}
                  </div>
                  <div className="text-right shrink-0">
                    <Money value={r.amount === 0 ? Math.abs(t?.amount ?? 0) : r.amount} signed className={cn("text-sm font-medium", r.amount > 0 ? "text-positive" : r.amount === 0 ? "text-fg-2" : "text-fg", cancelled && "line-through text-fg-3")} />
                    {t?.status === "partial" && <p className="text-[11px] text-fg-3">pago <Money value={t.paid_amount} /></p>}
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>
                    <RowMenu items={[
                      { label: t?.kind === "income" ? "Confirmar recebimento" : "Registrar pagamento", icon: CheckCircle2, onSelect: () => open({ type: "pay", tx: t! }), hidden: !canPay },
                      { label: "Desfazer baixa", icon: Undo2, onSelect: () => unpay(t!), hidden: !(t && (t.status === "paid" || t.status === "partial") && ["income", "expense", "debt_payment"].includes(t.kind)) },
                      { label: "Editar", icon: Pencil, onSelect: () => edit(r) },
                      { label: "Duplicar", icon: Copy, onSelect: () => duplicate(r), hidden: !!t?.investment_movement_id || t?.kind === "card_payment" || !!t?.debt_id },
                      { label: "Excluir", icon: Trash2, danger: true, onSelect: () => remove(r) },
                    ]} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {filtered.length > 500 && <p className="text-xs text-fg-3 text-center py-3">Exibindo os 500 lançamentos mais recentes. Use os filtros para refinar.</p>}
      </Card>
    </>
  );
}
