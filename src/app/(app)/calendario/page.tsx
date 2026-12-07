"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useFinance } from "@/components/providers";
import { useForms } from "@/components/forms/form-host";
import { PageHeader, Card, Button, Tabs, Money, Badge, EmptyState, Modal, cn } from "@/components/ui";
import { calendarEvents, CALENDAR_TYPE_LABEL, type CalendarEvent, type CalendarEventType } from "@/lib/finance/planning";
import { addDays, addMonthsToKey, endOfMonth, formatDate, monthKey, monthLabel, startOfMonth, startOfWeek, WEEKDAYS_SHORT, type ISODate, monthTitle } from "@/lib/dates";
import { TX_STATUS_LABEL } from "@/lib/labels";

const TYPE_COLOR: Record<CalendarEventType, string> = {
  expense: "var(--chart-2)", income: "var(--chart-1)", invoice_due: "var(--chart-3)", invoice_closing: "var(--text-3)", debt: "var(--critical)",
  subscription: "var(--chart-4)", investment_maturity: "var(--warning)", goal_deadline: "var(--brand)", transfer: "var(--text-3)", investment: "var(--chart-4)",
};

export default function CalendarPage() {
  const { data, engine } = useFinance();
  const { open } = useForms();
  const router = useRouter();
  const [view, setView] = React.useState<"month" | "week" | "day">("month");
  const [anchor, setAnchor] = React.useState<ISODate>(engine.today);
  const [detail, setDetail] = React.useState<CalendarEvent | null>(null);

  const month = monthKey(anchor);
  const [from, to] = view === "month" ? [startOfWeek(startOfMonth(month)), addDays(startOfWeek(endOfMonth(month)), 6)] : view === "week" ? [startOfWeek(anchor), addDays(startOfWeek(anchor), 6)] : [anchor, anchor];
  const events = calendarEvents(engine, from, to);
  const byDay = new Map<string, CalendarEvent[]>();
  events.forEach((e) => byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]));
  const move = (n: number) => setAnchor(view === "month" ? `${addMonthsToKey(month, n)}-01` : addDays(anchor, n * (view === "week" ? 7 : 1)));
  const title = view === "month" ? monthTitle(month) : view === "week" ? `${formatDate(from)} – ${formatDate(to)}` : formatDate(anchor);

  function openEvent(e: CalendarEvent) {
    if (e.ref.kind === "transaction") {
      const t = data.transactions.find((x) => x.id === e.ref.id);
      if (t && (t.kind === "income" || t.kind === "expense" || t.kind === "debt_payment")) return open({ type: "transaction", tx: t });
      if (t && t.kind === "transfer") return open({ type: "transfer", tx: t });
    }
    if (e.ref.kind === "recurrence") { const r = data.recurrences.find((x) => x.id === e.ref.id); if (r) return open({ type: "recurrence", rec: r }); }
    if (e.ref.kind === "goal") { const g = data.goals.find((x) => x.id === e.ref.id); if (g) return open({ type: "goal", goal: g }); }
    if (e.ref.kind === "investment") { const i = data.investments.find((x) => x.id === e.ref.id); if (i) return open({ type: "investment", inv: i }); }
    setDetail(e);
  }

  const days: ISODate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);

  const EventChip = ({ e, compact }: { e: CalendarEvent; compact?: boolean }) => (
    <button onClick={() => openEvent(e)} className={cn("w-full text-left rounded-md px-1.5 py-0.5 text-[11px] truncate flex items-center gap-1 hover:bg-surface-3", e.projected && "opacity-70 italic")} title={`${e.title}${e.amount ? ` — R$ ${(e.amount / 100).toFixed(2)}` : ""}`}>
      <span className="size-1.5 rounded-full shrink-0" style={{ background: TYPE_COLOR[e.type] }} />
      <span className={cn("truncate text-fg-2", e.status === "paid" && "line-through text-fg-3")}>{e.title}</span>
      {!compact && e.amount !== null && <Money value={e.amount} className="ml-auto text-fg-3" />}
    </button>
  );

  return (
    <>
      <PageHeader title="Calendário financeiro" description="Vencimentos, faturas, receitas, parcelas, assinaturas e vencimentos de investimentos." />
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Button variant="secondary" size="icon" onClick={() => move(-1)} aria-label="Anterior"><ChevronLeft className="size-4" /></Button>
        <Button variant="secondary" size="icon" onClick={() => move(1)} aria-label="Próximo"><ChevronRight className="size-4" /></Button>
        <Button variant="ghost" size="sm" onClick={() => setAnchor(engine.today)}>Hoje</Button>
        <h2 className="text-base font-semibold ml-1">{title}</h2>
        <Tabs className="ml-auto" value={view} onChange={setView} items={[{ value: "month", label: "Mês" }, { value: "week", label: "Semana" }, { value: "day", label: "Dia" }]} />
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mb-3 text-xs text-fg-3">
        {(["expense", "income", "invoice_due", "debt", "subscription", "investment_maturity"] as CalendarEventType[]).map((t) => <span key={t} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: TYPE_COLOR[t] }} />{CALENDAR_TYPE_LABEL[t]}</span>)}
        <span className="italic">itálico = ocorrência prevista</span>
      </div>
      {view === "day" ? (
        <Card>
          {events.length === 0 ? <EmptyState title="Nenhum compromisso neste dia" /> : (
            <ul className="divide-y divide-border">{events.map((e) => (
              <li key={e.id}><button onClick={() => openEvent(e)} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-surface-2">
                <span className="size-2.5 rounded-full" style={{ background: TYPE_COLOR[e.type] }} />
                <div className="flex-1 min-w-0"><p className="text-sm truncate">{e.title}</p><p className="text-xs text-fg-3">{CALENDAR_TYPE_LABEL[e.type]}{e.projected ? " · previsto" : e.status && TX_STATUS_LABEL[e.status as keyof typeof TX_STATUS_LABEL] ? ` · ${TX_STATUS_LABEL[e.status as keyof typeof TX_STATUS_LABEL]}` : ""}</p></div>
                {e.amount !== null && <Money value={e.amount} className="text-sm font-medium" />}
              </button></li>
            ))}</ul>
          )}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-border">{WEEKDAYS_SHORT.map((d) => <div key={d} className="px-2 py-2 text-[11px] font-medium text-fg-3 uppercase">{d}</div>)}</div>
          <div className="grid grid-cols-7">
            {days.map((d) => {
              const evs = byDay.get(d) ?? [];
              const outside = view === "month" && monthKey(d) !== month;
              const total = evs.filter((e) => e.amount && e.type !== "income" && e.type !== "invoice_closing" && e.type !== "transfer" && e.status !== "paid").reduce((s, e) => s + (e.amount ?? 0), 0);
              return (
                <div key={d} className={cn("border-b border-r border-border p-1.5 flex flex-col gap-0.5", view === "week" ? "min-h-72" : "min-h-24 sm:min-h-28", outside && "bg-surface-2/40")}>
                  <button onClick={() => { setAnchor(d); setView("day"); }} className={cn("self-start text-xs num rounded-md px-1.5 py-0.5 hover:bg-surface-3", d === engine.today ? "bg-brand text-brand-fg font-semibold" : outside ? "text-fg-3" : "text-fg-2")}>{Number(d.slice(8))}</button>
                  <div className="hidden sm:flex flex-col gap-0.5">
                    {evs.slice(0, view === "week" ? 12 : 3).map((e) => <EventChip key={e.id} e={e} compact={view === "month"} />)}
                    {evs.length > (view === "week" ? 12 : 3) && <button onClick={() => { setAnchor(d); setView("day"); }} className="text-[11px] text-fg-3 text-left px-1.5">+{evs.length - 3} mais</button>}
                  </div>
                  <div className="sm:hidden flex flex-wrap gap-0.5 px-1">{evs.slice(0, 4).map((e) => <span key={e.id} className="size-1.5 rounded-full" style={{ background: TYPE_COLOR[e.type] }} />)}</div>
                  {total > 0 && view === "month" && <span className="hidden md:block mt-auto text-[10px] text-fg-3 text-right num money-value">−{(total / 100).toLocaleString("pt-BR", { maximumFractionDigits: 0 })}</span>}
                </div>
              );
            })}
          </div>
        </Card>
      )}
      <Modal open={!!detail} onOpenChange={(o) => !o && setDetail(null)} title={detail?.title ?? ""} size="sm">
        {detail && (
          <div className="space-y-3 text-sm">
            <p><Badge>{CALENDAR_TYPE_LABEL[detail.type]}</Badge></p>
            <p className="text-fg-2">Data: {formatDate(detail.date)}</p>
            {detail.amount !== null && <p>Valor: <Money value={detail.amount} className="font-semibold" /></p>}
            {detail.ref.kind === "invoice" && <Button onClick={() => { setDetail(null); router.push(`/cartoes?card=${detail.ref.cardId}&invoice=${detail.ref.key}`); }}>Ver fatura</Button>}
            {detail.ref.kind === "transaction" && <Button variant="secondary" onClick={() => { setDetail(null); router.push("/transacoes"); }}>Abrir em Transações</Button>}
          </div>
        )}
      </Modal>
    </>
  );
}
