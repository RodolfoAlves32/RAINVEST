"use client";

import * as React from "react";
import { toast } from "sonner";
import { CheckCircle2, AlertTriangle, Clock, CalendarClock, Pencil, Undo2, XCircle } from "lucide-react";
import { useFinance } from "@/components/providers";
import { useForms } from "@/components/forms/form-host";
import { PageHeader, Card, Money, Badge, Tabs, Input, Select, Stat, EmptyState, RowMenu, Button, useConfirm, cn } from "@/components/ui";
import { pendingItems, PENDING_GROUP_LABEL, type PendingGroup, type PendingItem } from "@/lib/finance/planning";
import { addDays, endOfMonth, formatDate, startOfMonth } from "@/lib/dates";
import { api, errorMessage } from "@/lib/client/api";
import { TX_KIND_LABEL } from "@/lib/labels";

const GROUPS: (PendingGroup | "all")[] = ["all", "overdue", "today", "upcoming", "partial", "scheduled", "paid", "cancelled"];

export default function PendingPage() {
  const { engine } = useFinance();
  const { open } = useForms();
  const confirm = useConfirm();
  const [preset, setPreset] = React.useState<"month" | "7" | "30" | "custom">("month");
  const [from, setFrom] = React.useState(startOfMonth(engine.currentMonth));
  const [to, setTo] = React.useState(endOfMonth(engine.currentMonth));
  const [group, setGroup] = React.useState<PendingGroup | "all">("all");
  const [showIncome, setShowIncome] = React.useState(true);
  const range = preset === "month" ? [startOfMonth(engine.currentMonth), endOfMonth(engine.currentMonth)] : preset === "7" ? [engine.today, addDays(engine.today, 7)] : preset === "30" ? [engine.today, addDays(engine.today, 30)] : [from, to];
  const items = pendingItems(engine, range[0], range[1], showIncome);
  const visible = group === "all" ? items : items.filter((i) => i.group === group);
  const open_ = items.filter((i) => !["paid", "cancelled"].includes(i.group));
  const totalPending = open_.filter((i) => i.kind !== "income").reduce((s, i) => s + i.remaining, 0);
  const totalReceivable = open_.filter((i) => i.kind === "income").reduce((s, i) => s + i.remaining, 0);
  const overdue = items.filter((i) => i.group === "overdue" && i.kind !== "income");
  const impact = engine.totalBalance - totalPending + totalReceivable;

  async function cancel(i: PendingItem) {
    if (!i.tx || !(await confirm({ title: "Cancelar lançamento?", description: "O lançamento ficará registrado como cancelado e não afetará saldos." }))) return;
    try { await api.update("transactions", i.tx.id, { ...i.tx, status: "cancelled" }); toast.success("Lançamento cancelado"); } catch (e) { toast.error(errorMessage(e)); }
  }
  async function unpay(i: PendingItem) {
    try { await api.action("unpay", { id: i.tx!.id }); toast.success("Baixa desfeita"); } catch (e) { toast.error(errorMessage(e)); }
  }
  function pay(i: PendingItem) {
    if (i.type === "invoice") return open({ type: "invoicePayment", cardId: i.cardId!, invoiceKey: i.invoice!.key, remaining: i.remaining });
    open({ type: "pay", tx: i.tx! });
  }

  return (
    <>
      <PageHeader title="Central de pendências" description="Todas as obrigações financeiras do período: contas, parcelas de dívidas, faturas e receitas a receber." />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-4">
        <Stat label="Total a pagar" icon={Clock} value={<Money value={totalPending} />} sub={`${open_.filter((i) => i.kind !== "income").length} obrigação(ões)`} />
        <Stat label="Vencidas" icon={AlertTriangle} tone={overdue.length ? "negative" : undefined} value={<Money value={overdue.reduce((s, i) => s + i.remaining, 0)} />} sub={`${overdue.length} conta(s)`} />
        <Stat label="A receber" icon={CalendarClock} tone="positive" value={<Money value={totalReceivable} />} />
        <Stat label="Saldo após pendências" icon={CheckCircle2} tone={impact < 0 ? "negative" : undefined} value={<Money value={impact} className={cn(impact < 0 && "text-negative")} />} sub={<>Saldo atual <Money value={engine.totalBalance} /></>} />
      </div>
      <Card className="p-3 mb-4 flex flex-wrap items-center gap-2">
        <Select value={preset} onChange={(e) => setPreset(e.target.value as never)} className="w-auto" aria-label="Período">
          <option value="month">Mês atual</option><option value="7">Próximos 7 dias</option><option value="30">Próximos 30 dias</option><option value="custom">Personalizado</option>
        </Select>
        {preset === "custom" && <><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-auto" aria-label="De" /><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-auto" aria-label="Até" /></>}
        <label className="flex items-center gap-2 text-sm text-fg-2 ml-auto"><input type="checkbox" checked={showIncome} onChange={(e) => setShowIncome(e.target.checked)} className="accent-[var(--brand)]" /> Incluir receitas a receber</label>
      </Card>
      <Tabs className="mb-4" value={group} onChange={setGroup} items={GROUPS.map((g) => ({ value: g, label: g === "all" ? "Todas" : PENDING_GROUP_LABEL[g], count: g === "all" ? items.length : items.filter((i) => i.group === g).length }))} />
      <Card>
        {visible.length === 0 ? <EmptyState icon={CheckCircle2} title="Nenhuma pendência neste filtro" description="Contas vencidas aparecem sempre, independentemente do período." /> : (
          <ul className="divide-y divide-border">
            {visible.map((i) => {
              const urg = { critical: "bg-critical", high: "bg-warning", medium: "bg-info", low: "bg-border-strong" }[i.urgency];
              const isOpen = !["paid", "cancelled"].includes(i.group);
              return (
                <li key={i.id} className="flex items-center gap-3 px-4 py-3">
                  <span className={cn("w-1 self-stretch rounded-full", urg)} aria-hidden />
                  <div className="w-14 text-center shrink-0">
                    <p className="text-sm font-semibold num">{formatDate(i.date).slice(0, 5)}</p>
                    <p className={cn("text-[11px]", i.daysLeft < 0 && isOpen ? "text-critical" : "text-fg-3")}>{!isOpen ? "—" : i.daysLeft < 0 ? `${-i.daysLeft}d atraso` : i.daysLeft === 0 ? "hoje" : `em ${i.daysLeft}d`}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-fg truncate">{i.title}</p>
                    <p className="text-xs text-fg-3">{i.type === "invoice" ? "Fatura de cartão" : TX_KIND_LABEL[i.kind as keyof typeof TX_KIND_LABEL]}{i.tx?.account_id ? ` · ${engine.accountName(i.tx.account_id)}` : ""}</p>
                  </div>
                  <Badge tone={i.group === "overdue" ? "critical" : i.group === "paid" ? "positive" : i.group === "today" ? "warning" : i.group === "partial" ? "info" : "neutral"} className="hidden sm:inline-flex">{PENDING_GROUP_LABEL[i.group]}</Badge>
                  <div className="text-right shrink-0">
                    <Money value={i.kind === "income" ? i.remaining || i.amount : -(i.remaining || i.amount)} className={cn("text-sm font-medium", i.kind === "income" && "text-positive")} />
                    {i.paid > 0 && isOpen && <p className="text-[11px] text-fg-3">de <Money value={i.amount} /></p>}
                  </div>
                  {isOpen ? <Button size="sm" variant="secondary" onClick={() => pay(i)} className="hidden sm:inline-flex">{i.kind === "income" ? "Receber" : "Pagar"}</Button> : <span className="hidden sm:block w-[72px]" />}
                  <RowMenu items={[
                    { label: i.kind === "income" ? "Confirmar recebimento" : "Pagar (total ou parcial)", icon: CheckCircle2, onSelect: () => pay(i), hidden: !isOpen },
                    { label: "Editar", icon: Pencil, onSelect: () => open({ type: "transaction", tx: i.tx! }), hidden: !i.tx },
                    { label: "Desfazer baixa", icon: Undo2, onSelect: () => unpay(i), hidden: !(i.tx && (i.group === "paid" || i.paid > 0)) },
                    { label: "Cancelar", icon: XCircle, danger: true, onSelect: () => cancel(i), hidden: !(i.tx && isOpen) },
                  ]} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
