"use client";

import * as React from "react";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Plus, CreditCard, Pencil, Trash2, Undo2, FastForward, ShoppingBag } from "lucide-react";
import { useFinance } from "@/components/providers";
import { useForms } from "@/components/forms/form-host";
import { PageHeader, Card, CardHeader, Button, Money, Badge, Progress, Tabs, EmptyState, RowMenu, Modal, useConfirm, Field, cn } from "@/components/ui";
import { MoneyInput } from "@/components/forms/fields";
import { ChartCard, BarsChart, RankBars, C } from "@/components/charts";
import { api, errorMessage } from "@/lib/client/api";
import { formatDate, monthLabel, addMonthsToKey, monthTitle } from "@/lib/dates";
import { formatMoney, formatPercent } from "@/lib/money";
import { BRAND_LABEL } from "@/lib/labels";
import type { Invoice, InvoiceStatus } from "@/lib/finance/cards";
import type { CardPurchase } from "@/lib/types";

const STATUS: Record<InvoiceStatus, { label: string; tone: "neutral" | "brand" | "warning" | "positive" | "critical" | "info" }> = {
  open: { label: "Aberta", tone: "brand" }, closed: { label: "Fechada", tone: "warning" }, paid: { label: "Paga", tone: "positive" },
  overdue: { label: "Vencida", tone: "critical" }, future: { label: "Futura", tone: "neutral" }, empty: { label: "Sem lançamentos", tone: "neutral" },
};

function CardsInner() {
  const { data, engine } = useFinance();
  const { open } = useForms();
  const confirm = useConfirm();
  const params = useSearchParams();
  const [selected, setSelected] = React.useState<string | null>(params.get("card"));
  const summary = engine.cards.find((c) => c.card.id === selected) ?? engine.cards.find((c) => c.card.active) ?? engine.cards[0];
  const [invKey, setInvKey] = React.useState<string | null>(params.get("invoice"));
  const [tab, setTab] = React.useState<"invoice" | "purchases" | "installments">("invoice");
  const [anticipate, setAnticipate] = React.useState(false);

  if (!summary) {
    return (
      <>
        <PageHeader title="Cartões de crédito" />
        <Card><EmptyState icon={CreditCard} title="Nenhum cartão cadastrado" description="Cadastre seus cartões com limite e datas de fechamento e vencimento. Compras parceladas serão distribuídas automaticamente nas faturas." action={<Button onClick={() => open({ type: "card" })}>Cadastrar cartão</Button>} /></Card>
      </>
    );
  }
  const card = summary.card;
  const openKey = summary.openInvoice?.key ?? engine.currentMonth;
  const invoices = summary.invoices.filter((i) => i.total !== 0 || i.paid > 0 || i.key === openKey);
  const inv: Invoice | undefined = invoices.find((i) => i.key === (invKey ?? "")) ?? invoices.find((i) => i.status === "overdue" || i.status === "closed") ?? summary.openInvoice;
  const purchases = data.cardPurchases.filter((p) => p.card_id === card.id);
  const pMap = new Map(data.cardPurchases.map((p) => [p.id, p]));
  const future = data.cardInstallments.filter((i) => i.card_id === card.id && i.status === "active" && i.kind === "installment" && i.invoice_month > openKey);

  const projection = Array.from({ length: 12 }, (_, k) => addMonthsToKey(openKey, k)).map((m) => {
    const i = summary.invoices.find((x) => x.key === m);
    return { m: monthLabel(m, true), fatura: i?.total ?? 0 };
  });
  let used = summary.used;
  const limitProj = projection.map((p, k) => { if (k > 0) used -= projection[k - 1].fatura; return { m: p.m, comprometido: Math.max(used, 0) }; });
  const byCard = engine.cards.map((c) => ({ label: c.card.name, value: c.invoices.filter((i) => i.key === engine.currentMonth).reduce((s, i) => s + Math.max(i.total, 0), 0), color: c.card.color }));

  async function refund(p: CardPurchase) {
    if (!(await confirm({ title: "Estornar compra?", description: "Parcelas em faturas ainda abertas ou futuras serão canceladas. Parcelas já faturadas voltam como crédito na fatura atual.", confirmLabel: "Estornar" }))) return;
    try { await api.action("refund", { purchase_id: p.id }); toast.success("Compra estornada"); } catch (e) { toast.error(errorMessage(e)); }
  }
  async function removePurchase(p: CardPurchase) {
    if (!(await confirm({ title: "Excluir compra?", description: "A compra e todas as suas parcelas serão excluídas. Para devoluções use “Estornar”.", confirmLabel: "Excluir", danger: true }))) return;
    try { await api.remove("card_purchases", p.id); toast.success("Compra excluída"); } catch (e) { toast.error(errorMessage(e)); }
  }
  async function removeCard() {
    if (!(await confirm({ title: `Excluir o cartão ${card.name}?`, description: "Todas as compras e parcelas deste cartão serão excluídas. Pagamentos de fatura já registrados permanecem nas contas. Para manter o histórico, prefira desativar.", confirmLabel: "Excluir", danger: true }))) return;
    try { await api.remove("cards", card.id); setSelected(null); toast.success("Cartão excluído"); } catch (e) { toast.error(errorMessage(e)); }
  }
  async function removePayment(id: string) {
    if (!(await confirm({ title: "Excluir pagamento da fatura?", description: "O valor voltará ao saldo da conta e a fatura ficará novamente em aberto.", danger: true, confirmLabel: "Excluir" }))) return;
    try { await api.remove("transactions", id); toast.success("Pagamento excluído"); } catch (e) { toast.error(errorMessage(e)); }
  }

  const payments = inv ? data.transactions.filter((t) => t.kind === "card_payment" && t.card_id === card.id && t.invoice_month === inv.key) : [];

  return (
    <>
      <PageHeader title="Cartões de crédito" description="Faturas por ciclo de fechamento. Pagar a fatura não gera nova despesa: as compras já foram contabilizadas."
        actions={<><Button variant="secondary" onClick={() => open({ type: "card" })}><Plus className="size-4" /> Cartão</Button><Button onClick={() => open({ type: "cardPurchase", cardId: card.id })}><ShoppingBag className="size-4" /> Nova compra</Button></>} />

      <div className="flex gap-3 overflow-x-auto scroll-thin pb-2 mb-4">
        {engine.cards.map((c) => (
          <button key={c.card.id} onClick={() => { setSelected(c.card.id); setInvKey(null); }}
            className={cn("shrink-0 w-64 text-left rounded-xl border p-4 transition-colors relative overflow-hidden", c.card.id === card.id ? "border-brand/60 bg-surface ring-1 ring-brand/30" : "border-border bg-surface hover:border-border-strong", !c.card.active && "opacity-60")}>
            <span className="absolute inset-x-0 top-0 h-1" style={{ background: c.card.color }} />
            <div className="flex justify-between items-start"><p className="font-medium text-fg truncate">{c.card.name}</p><span className="text-[11px] text-fg-3">{BRAND_LABEL[c.card.brand] ?? ""}</span></div>
            <p className="text-xs text-fg-3 mb-3">{c.card.institution || "—"} · fecha dia {c.card.closing_day} · vence dia {c.card.due_day}</p>
            <div className="flex justify-between text-xs mb-1"><span className="text-fg-3">Usado <Money value={c.used} className="text-fg" /></span><span className="text-fg-3">{formatPercent(c.usedPct, 0)}</span></div>
            <Progress value={c.usedPct} tone={c.usedPct > 90 ? "critical" : c.usedPct > 70 ? "warning" : "brand"} />
            <p className="text-xs text-fg-3 mt-2">Disponível <Money value={c.available} className="text-fg font-medium" /></p>
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-4 mb-4">
        <Card className="p-4"><p className="text-xs text-fg-3">Limite total</p><Money value={card.limit_amount} className="text-lg font-semibold" /></Card>
        <Card className="p-4"><p className="text-xs text-fg-3">Limite utilizado</p><Money value={summary.used} className="text-lg font-semibold" /></Card>
        <Card className="p-4"><p className="text-xs text-fg-3">Limite disponível</p><Money value={summary.available} className={cn("text-lg font-semibold", summary.available < 0 && "text-negative")} /></Card>
        <Card className="p-4 flex items-center justify-between gap-2">
          <div><p className="text-xs text-fg-3">Parcelas futuras</p><Money value={summary.remainingInstallments} className="text-lg font-semibold" /></div>
          <RowMenu items={[{ label: "Editar cartão", icon: Pencil, onSelect: () => open({ type: "card", card }) }, { label: "Excluir cartão", icon: Trash2, danger: true, onSelect: removeCard }]} />
        </Card>
      </div>

      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: "invoice", label: "Faturas" }, { value: "purchases", label: "Histórico de compras", count: purchases.length }, { value: "installments", label: "Parcelas restantes", count: future.length }]} />

      {tab === "invoice" && (
        <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          <Card className="p-2 h-fit max-h-[520px] overflow-y-auto scroll-thin">
            {invoices.map((i) => (
              <button key={i.key} onClick={() => setInvKey(i.key)} className={cn("w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-left", inv?.key === i.key ? "bg-surface-2" : "hover:bg-surface-2/60")}>
                <div className="min-w-0"><p className="text-sm">{monthTitle(i.key)}</p><Badge tone={STATUS[i.status].tone}>{STATUS[i.status].label}{i.partial ? " · parcial" : ""}</Badge></div>
                <Money value={i.total} className="text-sm whitespace-nowrap shrink-0" />
              </button>
            ))}
          </Card>
          {inv && (
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-border">
                <div>
                  <h3 className="font-semibold">Fatura de {monthLabel(inv.key)} <Badge tone={STATUS[inv.status].tone} className="ml-1">{STATUS[inv.status].label}</Badge></h3>
                  <p className="text-xs text-fg-3 mt-0.5">Fechamento {formatDate(inv.closing)} · Vencimento {formatDate(inv.due)}</p>
                </div>
                <div className="text-right">
                  <Money value={inv.total} className="text-xl font-semibold" />
                  {inv.paid > 0 && <p className="text-xs text-fg-3">Pago <Money value={inv.paid} /> · Restante <Money value={inv.remaining} /></p>}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 px-5 py-3 border-b border-border">
                <Button size="sm" disabled={inv.remaining <= 0} onClick={() => open({ type: "invoicePayment", cardId: card.id, invoiceKey: inv.key, remaining: inv.remaining })}>Pagar fatura</Button>
                {future.length > 0 && <Button size="sm" variant="secondary" onClick={() => setAnticipate(true)}><FastForward className="size-4" /> Antecipar parcelas</Button>}
              </div>
              {inv.items.length === 0 ? <EmptyState title="Fatura sem lançamentos" /> : (
                <ul className="divide-y divide-border">
                  {inv.items.map((i) => {
                    const p = pMap.get(i.purchase_id);
                    return (
                      <li key={i.id} className="flex items-center gap-3 px-5 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm truncate">{i.kind === "refund_credit" ? `Estorno: ${p?.description}` : i.kind === "discount" ? "Desconto por antecipação" : p?.description}</p>
                          <p className="text-xs text-fg-3">{p ? formatDate(p.purchase_date) : ""}{i.total > 1 && i.kind === "installment" ? ` · parcela ${i.number}/${i.total}` : ""}{i.anticipated ? " · antecipada" : ""}{p?.category_id ? ` · ${engine.categoryName(p.category_id)}` : ""}</p>
                        </div>
                        <Money value={i.amount} className={cn("text-sm", i.amount < 0 && "text-positive")} />
                      </li>
                    );
                  })}
                </ul>
              )}
              {payments.length > 0 && (
                <div className="px-5 py-3 border-t border-border">
                  <p className="text-xs font-medium text-fg-3 mb-2">Pagamentos</p>
                  {payments.map((t) => (
                    <div key={t.id} className="flex items-center justify-between text-sm py-1">
                      <span className="text-fg-2">{formatDate(t.paid_date)} · {engine.accountName(t.account_id)}</span>
                      <span className="flex items-center gap-2"><Money value={t.paid_amount} className="text-positive" /><button onClick={() => removePayment(t.id)} className="text-fg-3 hover:text-critical" aria-label="Excluir pagamento"><Trash2 className="size-3.5" /></button></span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      {tab === "purchases" && (
        <Card>
          {purchases.length === 0 ? <EmptyState icon={ShoppingBag} title="Nenhuma compra neste cartão" action={<Button onClick={() => open({ type: "cardPurchase", cardId: card.id })}>Lançar compra</Button>} /> : (
            <ul className="divide-y divide-border">
              {purchases.map((p) => {
                const its = data.cardInstallments.filter((i) => i.purchase_id === p.id && i.kind === "installment");
                const remaining = its.filter((i) => i.status === "active" && i.invoice_month > openKey).length;
                return (
                  <li key={p.id} className="flex items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className={cn("text-sm truncate", p.status === "refunded" && "line-through text-fg-3")}>{p.description}</p>
                      <p className="text-xs text-fg-3">{formatDate(p.purchase_date)} · {p.installments > 1 ? `${p.installments}x de ${formatMoney(its[1]?.amount ?? its[0]?.amount ?? 0)}` : "À vista"}{remaining ? ` · ${remaining} parcela(s) restante(s)` : ""} · {engine.categoryName(p.category_id)}</p>
                    </div>
                    {p.status === "refunded" && <Badge>Estornada</Badge>}
                    <Money value={p.amount} className="text-sm font-medium" />
                    <RowMenu items={[
                      { label: "Editar", icon: Pencil, onSelect: () => open({ type: "cardPurchase", purchase: p }), hidden: p.status === "refunded" },
                      { label: "Estornar", icon: Undo2, onSelect: () => refund(p), hidden: p.status === "refunded" },
                      { label: "Excluir", icon: Trash2, danger: true, onSelect: () => removePurchase(p) },
                    ]} />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {tab === "installments" && (
        <Card>
          {future.length === 0 ? <EmptyState title="Nenhuma parcela futura" /> : (
            <ul className="divide-y divide-border">
              {future.map((i) => <li key={i.id} className="flex items-center gap-3 px-5 py-2.5"><div className="flex-1 min-w-0"><p className="text-sm truncate">{pMap.get(i.purchase_id)?.description}</p><p className="text-xs text-fg-3">Parcela {i.number}/{i.total} · fatura de {monthLabel(i.invoice_month)}</p></div><Money value={i.amount} className="text-sm" /></li>)}
            </ul>
          )}
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2 mt-4">
        <ChartCard title="Projeção de comprometimento do limite" description="Limite ainda comprometido no início de cada fatura, considerando apenas compras já lançadas"
          table={{ columns: ["Fatura", "Valor da fatura", "Limite comprometido"], rows: projection.map((p, k) => [p.m, formatMoney(p.fatura), formatMoney(limitProj[k].comprometido)]) }}>
          <BarsChart data={projection.map((p, k) => ({ ...p, comprometido: limitProj[k].comprometido }))} xKey="m" series={[{ key: "fatura", label: "Valor da fatura", color: C.third }, { key: "comprometido", label: "Limite comprometido", color: C.fourth }]} height={240} />
        </ChartCard>
        <ChartCard title="Gastos por cartão" description={`Faturas de ${monthLabel(engine.currentMonth)}`} empty={byCard.every((b) => !b.value)}
          table={{ columns: ["Cartão", "Valor"], rows: byCard.map((b) => [b.label, formatMoney(b.value)]) }}>
          <RankBars items={byCard} color={C.third} />
        </ChartCard>
      </div>

      {anticipate && <AnticipateModal cardId={card.id} onClose={() => setAnticipate(false)} />}
    </>
  );
}

function AnticipateModal({ cardId, onClose }: { cardId: string; onClose: () => void }) {
  const { data, engine } = useFinance();
  const summary = engine.cards.find((c) => c.card.id === cardId)!;
  const openKey = summary.openInvoice?.key ?? engine.currentMonth;
  const items = data.cardInstallments.filter((i) => i.card_id === cardId && i.status === "active" && i.kind === "installment" && i.invoice_month > openKey);
  const pMap = new Map(data.cardPurchases.map((p) => [p.id, p]));
  const [sel, setSel] = React.useState<string[]>([]);
  const [discount, setDiscount] = React.useState<number | null>(0);
  const [busy, setBusy] = React.useState(false);
  const total = items.filter((i) => sel.includes(i.id)).reduce((s, i) => s + i.amount, 0);
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Antecipar parcelas" description={`As parcelas selecionadas serão movidas para a fatura de ${monthLabel(openKey)}.`} size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={busy} disabled={!sel.length} onClick={async () => {
        setBusy(true);
        try { await api.action("anticipate", { installment_ids: sel, discount: discount ?? 0 }); toast.success("Parcelas antecipadas"); onClose(); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
      }}>Antecipar {sel.length ? `(${formatMoney(total - (discount ?? 0))})` : ""}</Button></>}>
      <ul className="divide-y divide-border border border-border rounded-lg max-h-80 overflow-y-auto scroll-thin mb-4">
        {items.map((i) => (
          <li key={i.id}><label className="flex items-center gap-3 px-3 py-2 cursor-pointer">
            <input type="checkbox" className="accent-[var(--brand)]" checked={sel.includes(i.id)} onChange={(e) => setSel((s) => (e.target.checked ? [...s, i.id] : s.filter((x) => x !== i.id)))} />
            <span className="flex-1 text-sm truncate">{pMap.get(i.purchase_id)?.description} · {i.number}/{i.total} · {monthLabel(i.invoice_month, true)}</span>
            <Money value={i.amount} className="text-sm" />
          </label></li>
        ))}
      </ul>
      <Field label="Desconto concedido pelo emissor (opcional)" hint="Informe o desconto exibido pelo banco. Ele entra como crédito na fatura.">
        <MoneyInput value={discount} onChange={setDiscount} />
      </Field>
    </Modal>
  );
}

export default function CardsPage() {
  return <Suspense><CardsInner /></Suspense>;
}
