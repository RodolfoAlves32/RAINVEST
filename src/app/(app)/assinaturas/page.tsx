"use client";

import * as React from "react";
import { toast } from "sonner";
import { Plus, Repeat, Pencil, Trash2, Pause, Play, XCircle, History } from "lucide-react";
import { useFinance } from "@/components/providers";
import { useForms } from "@/components/forms/form-host";
import { PageHeader, Card, Button, Money, Badge, Tabs, Stat, EmptyState, RowMenu, Modal, useConfirm, cn } from "@/components/ui";
import { FREQUENCY_LABEL, monthlyEquivalent, annualEquivalent } from "@/lib/finance/recurrence";
import { PAYMENT_METHOD_LABEL } from "@/lib/labels";
import { formatDate, diffDays } from "@/lib/dates";
import { api, errorMessage } from "@/lib/client/api";
import type { Recurrence } from "@/lib/types";

export default function SubscriptionsPage() {
  const { data, engine } = useFinance();
  const { open } = useForms();
  const confirm = useConfirm();
  const [tab, setTab] = React.useState<"subs" | "recurring" | "income">("subs");
  const [history, setHistory] = React.useState<Recurrence | null>(null);
  const list = data.recurrences.filter((r) => (tab === "subs" ? r.is_subscription : tab === "recurring" ? !r.is_subscription && r.kind === "expense" : r.kind === "income"));
  const subs = data.recurrences.filter((r) => r.is_subscription && r.status === "active");
  const monthly = subs.reduce((s, r) => s + monthlyEquivalent(r.amount, r.frequency, r.interval_days), 0);
  const allExpense = data.recurrences.filter((r) => r.kind === "expense" && r.status === "active").reduce((s, r) => s + monthlyEquivalent(r.amount, r.frequency, r.interval_days), 0);
  const next = [...subs].sort((a, b) => (a.next_date < b.next_date ? -1 : 1))[0];

  async function setStatus(r: Recurrence, status: Recurrence["status"]) {
    if (status === "cancelled" && !(await confirm({ title: `Cancelar ${r.description}?`, description: "Cobranças futuras pendentes ainda não pagas continuarão listadas; você pode cancelá-las individualmente. Nenhuma nova cobrança será gerada.", confirmLabel: "Cancelar assinatura", danger: true }))) return;
    try { await api.update("recurrences", r.id, { ...r, status, cancelled_at: status === "cancelled" ? data.today : null }); toast.success("Status atualizado"); } catch (e) { toast.error(errorMessage(e)); }
  }
  async function remove(r: Recurrence) {
    if (!(await confirm({ title: "Excluir recorrência?", description: "Lançamentos futuros ainda pendentes serão removidos. Lançamentos já pagos permanecem no histórico.", confirmLabel: "Excluir", danger: true }))) return;
    try { await api.remove("recurrences", r.id); toast.success("Recorrência excluída"); } catch (e) { toast.error(errorMessage(e)); }
  }

  return (
    <>
      <PageHeader title="Assinaturas e recorrências" description="Serviços recorrentes, contas fixas e receitas periódicas. As cobranças são geradas automaticamente."
        actions={<><Button variant="secondary" onClick={() => open({ type: "recurrence" })}><Repeat className="size-4" /> Recorrência</Button><Button onClick={() => open({ type: "recurrence", subscription: true })}><Plus className="size-4" /> Assinatura</Button></>} />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-4">
        <Stat label="Assinaturas ativas" value={<span className="num">{subs.length}</span>} />
        <Stat label="Custo mensal" value={<Money value={monthly} />} sub="Assinaturas" />
        <Stat label="Custo anual" value={<Money value={monthly * 12} />} sub="Assinaturas" />
        <Stat label="Próxima cobrança" value={next ? <span className="text-base">{next.description}</span> : "—"} sub={next ? `${formatDate(next.next_date)} · ${(next.amount / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` : undefined} />
      </div>
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[
        { value: "subs", label: "Assinaturas", count: data.recurrences.filter((r) => r.is_subscription).length },
        { value: "recurring", label: "Despesas recorrentes", count: data.recurrences.filter((r) => !r.is_subscription && r.kind === "expense").length },
        { value: "income", label: "Receitas recorrentes", count: data.recurrences.filter((r) => r.kind === "income").length },
      ]} />
      <Card>
        {list.length === 0 ? <EmptyState icon={Repeat} title="Nada cadastrado aqui" description="Cadastre streaming, academia, internet, softwares, mensalidades, salário e outras recorrências." action={<Button onClick={() => open({ type: "recurrence", subscription: tab === "subs" })}>Cadastrar</Button>} /> : (
          <ul className="divide-y divide-border">
            {list.map((r) => {
              const changes = data.priceChanges.filter((p) => p.recurrence_id === r.id);
              const days = diffDays(engine.today, r.next_date);
              return (
                <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="size-9 rounded-lg grid place-items-center bg-surface-2 border border-border shrink-0"><Repeat className="size-4 text-fg-3" /></div>
                  <div className="flex-1 min-w-0">
                    <p className={cn("text-sm truncate", r.status === "cancelled" && "text-fg-3 line-through")}>{r.description}</p>
                    <p className="text-xs text-fg-3 truncate">
                      {FREQUENCY_LABEL[r.frequency]}{r.frequency === "custom" ? ` (${r.interval_days} dias)` : ""} · {r.card_id ? `Cartão: ${engine.cardName(r.card_id)}` : PAYMENT_METHOD_LABEL[r.payment_method] ?? r.payment_method}
                      {r.status === "active" ? ` · próxima ${formatDate(r.next_date)}${days >= 0 && days <= 7 ? ` (em ${days}d)` : ""}` : ""}
                      {r.renewal_date ? ` · renova ${formatDate(r.renewal_date)}` : ""}{r.cancelled_at ? ` · cancelada em ${formatDate(r.cancelled_at)}` : ""}
                    </p>
                  </div>
                  {changes.length > 0 && <button onClick={() => setHistory(r)} className="hidden sm:flex"><Badge tone="info">{changes.length} reajuste(s)</Badge></button>}
                  <Badge tone={r.status === "active" ? "positive" : r.status === "paused" ? "warning" : "neutral"}>{r.status === "active" ? "Ativa" : r.status === "paused" ? "Pausada" : "Cancelada"}</Badge>
                  <div className="text-right w-28 shrink-0">
                    <Money value={r.amount} className={cn("text-sm font-medium", r.kind === "income" && "text-positive")} />
                    <p className="text-[11px] text-fg-3"><Money value={monthlyEquivalent(r.amount, r.frequency, r.interval_days)} />/mês · <Money value={annualEquivalent(r.amount, r.frequency, r.interval_days)} />/ano</p>
                  </div>
                  <RowMenu items={[
                    { label: "Editar / reajustar", icon: Pencil, onSelect: () => open({ type: "recurrence", rec: r }) },
                    { label: "Histórico de reajustes", icon: History, onSelect: () => setHistory(r) },
                    { label: "Pausar", icon: Pause, onSelect: () => setStatus(r, "paused"), hidden: r.status !== "active" },
                    { label: "Reativar", icon: Play, onSelect: () => setStatus(r, "active"), hidden: r.status === "active" },
                    { label: "Cancelar", icon: XCircle, onSelect: () => setStatus(r, "cancelled"), hidden: r.status === "cancelled" },
                    { label: "Excluir", icon: Trash2, danger: true, onSelect: () => remove(r) },
                  ]} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <p className="text-xs text-fg-3 mt-3">Total de despesas recorrentes ativas: <Money value={allExpense} />/mês. Recorrências em conta geram lançamentos pendentes até o fim do mês seguinte; no cartão, a compra é lançada na data da cobrança.</p>
      <Modal open={!!history} onOpenChange={(o) => !o && setHistory(null)} title={`Reajustes · ${history?.description ?? ""}`} size="sm">
        {history && (data.priceChanges.filter((p) => p.recurrence_id === history.id).length === 0 ? <p className="text-sm text-fg-3">Nenhum reajuste registrado. Ao alterar o valor da recorrência, o reajuste é registrado automaticamente.</p> : (
          <ul className="space-y-2">{data.priceChanges.filter((p) => p.recurrence_id === history.id).map((p) => {
            const d = ((p.new_amount - p.old_amount) / p.old_amount) * 100;
            return <li key={p.id} className="flex justify-between text-sm"><span className="text-fg-2">{formatDate(p.changed_at)}</span><span><Money value={p.old_amount} /> → <Money value={p.new_amount} className="font-medium" /> <span className={cn("text-xs", d > 0 ? "text-negative" : "text-positive")}>({d > 0 ? "+" : ""}{d.toFixed(1)}%)</span></span></li>;
          })}</ul>
        ))}
      </Modal>
    </>
  );
}
