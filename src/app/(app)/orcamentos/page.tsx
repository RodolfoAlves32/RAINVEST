"use client";

import * as React from "react";
import { toast } from "sonner";
import { Plus, Copy, Pencil, Trash2, PieChart, CheckCircle2, AlertTriangle, XCircle } from "lucide-react";
import { useFinance } from "@/components/providers";
import { useForms } from "@/components/forms/form-host";
import { PageHeader, Card, Button, Money, Progress, Stat, EmptyState, RowMenu, useConfirm, cn } from "@/components/ui";
import { ChartCard, BarsChart, C } from "@/components/charts";
import { budgetRows, type BudgetLevel } from "@/lib/finance/planning";
import { addMonthsToKey, monthLabel, monthTitle } from "@/lib/dates";
import { formatMoney, formatPercent } from "@/lib/money";
import { api, errorMessage, refreshData, request } from "@/lib/client/api";

const LEVEL: Record<BudgetLevel, { label: string; icon: React.ComponentType<{ className?: string }>; cls: string; tone: "brand" | "warning" | "critical" }> = {
  ok: { label: "Controlado", icon: CheckCircle2, cls: "text-positive", tone: "brand" },
  warning: { label: "Próximo do limite", icon: AlertTriangle, cls: "text-warning", tone: "warning" },
  over: { label: "Ultrapassado", icon: XCircle, cls: "text-critical", tone: "critical" },
};

export default function BudgetsPage() {
  const { data, engine } = useFinance();
  const { open } = useForms();
  const confirm = useConfirm();
  const [month, setMonth] = React.useState(engine.currentMonth);
  const rows = budgetRows(engine, month);
  const planned = rows.reduce((s, r) => s + r.planned, 0);
  const used = rows.reduce((s, r) => s + r.used, 0);
  const projected = rows.reduce((s, r) => s + r.projected, 0);
  const isFuture = month > engine.currentMonth;
  const stats = engine.monthStats(month);
  const unbudgeted = [...stats.byCategory.entries()].filter(([id]) => !rows.some((r) => r.categoryId === id)).reduce((s, [, v]) => s + v, 0);

  async function copyFrom(src: string) {
    const srcBudgets = data.budgets.filter((b) => b.month === src);
    if (!srcBudgets.length) return toast.info(`Não há orçamentos em ${monthLabel(src)}`);
    const existing = new Set(data.budgets.filter((b) => b.month === month).map((b) => b.category_id));
    let n = 0;
    try {
      for (const b of srcBudgets) if (!existing.has(b.category_id)) { await request("POST", "/api/r/budgets", { category_id: b.category_id, month, amount: b.amount }); n++; }
      await refreshData();
      toast.success(n ? `${n} orçamento(s) copiado(s)` : "Os orçamentos já existiam neste mês");
    } catch (e) { toast.error(errorMessage(e)); }
  }

  return (
    <>
      <PageHeader title="Orçamentos" description="Limites mensais por categoria comparados às despesas realizadas (cartão pelo mês da fatura)."
        actions={<><Button variant="secondary" onClick={() => copyFrom(addMonthsToKey(month, -1))}><Copy className="size-4" /> Copiar do mês anterior</Button><Button onClick={() => open({ type: "budget", month })}><Plus className="size-4" /> Orçamento</Button></>} />
      <div className="flex items-center gap-2 mb-4">
        <Button variant="secondary" size="icon" onClick={() => setMonth(addMonthsToKey(month, -1))} aria-label="Mês anterior">‹</Button>
        <span className="w-44 text-center font-medium">{monthTitle(month)}</span>
        <Button variant="secondary" size="icon" onClick={() => setMonth(addMonthsToKey(month, 1))} aria-label="Próximo mês">›</Button>
        {isFuture && <span className="text-xs text-fg-3 ml-2">Planejamento de mês futuro</span>}
      </div>
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-4">
        <Stat label="Planejado" value={<Money value={planned} />} />
        <Stat label="Utilizado" value={<Money value={used} />} sub={planned ? formatPercent((used / planned) * 100) + " do total" : undefined} />
        <Stat label="Restante" value={<Money value={planned - used} className={cn(planned - used < 0 && "text-negative")} />} />
        <Stat label="Projeção até o fim do mês" value={<Money value={projected} className={cn(projected > planned && "text-negative")} />} sub={unbudgeted ? `Fora do orçamento: ${formatMoney(unbudgeted)}` : undefined} />
      </div>
      {rows.length === 0 ? (
        <Card><EmptyState icon={PieChart} title="Nenhum orçamento neste mês" description="Defina limites por categoria para acompanhar seus gastos com indicadores verde, amarelo e vermelho." action={<Button onClick={() => open({ type: "budget", month })}>Criar orçamento</Button>} /></Card>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 mb-4">
            {rows.sort((a, b) => b.pct - a.pct).map((r) => {
              const L = LEVEL[r.level];
              const b = data.budgets.find((x) => x.id === r.budgetId)!;
              return (
                <Card key={r.budgetId} className="p-4">
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2 min-w-0"><span className="size-2.5 rounded-full shrink-0" style={{ background: engine.categoryColor(r.categoryId) }} /><span className="font-medium truncate">{engine.categoryName(r.categoryId)}</span></div>
                    <RowMenu items={[
                      { label: "Editar", icon: Pencil, onSelect: () => open({ type: "budget", budget: b, month }) },
                      { label: "Excluir", icon: Trash2, danger: true, onSelect: async () => { if (await confirm({ title: "Excluir orçamento?", danger: true, confirmLabel: "Excluir" })) { try { await api.remove("budgets", b.id); } catch (e) { toast.error(errorMessage(e)); } } } },
                    ]} />
                  </div>
                  <div className="flex items-end justify-between mb-2">
                    <div><Money value={r.used} className="text-lg font-semibold" /><span className="text-xs text-fg-3"> de <Money value={r.planned} /></span></div>
                    <span className={cn("flex items-center gap-1 text-xs font-medium", L.cls)}><L.icon className="size-3.5" /> {formatPercent(r.pct, 0)}</span>
                  </div>
                  <Progress value={r.pct} tone={L.tone} label={`${engine.categoryName(r.categoryId)}: ${L.label}`} />
                  <div className="flex justify-between text-xs text-fg-3 mt-2">
                    <span>{L.label}</span>
                    <span>{r.remaining >= 0 ? <>Resta <Money value={r.remaining} /></> : <>Excedeu <Money value={-r.remaining} className="text-negative" /></>}</span>
                  </div>
                  {(r.pending > 0 || (month === engine.currentMonth && r.projected !== r.used)) && <p className="text-xs text-fg-3 mt-1">Projeção: <Money value={r.projected} className={cn(r.projected > r.planned && "text-negative")} />{r.pending > 0 && <> · pendente <Money value={r.pending} /></>}</p>}
                </Card>
              );
            })}
          </div>
          <ChartCard title="Planejado × realizado" description={monthLabel(month)} table={{ columns: ["Categoria", "Planejado", "Realizado"], rows: rows.map((r) => [engine.categoryName(r.categoryId), formatMoney(r.planned), formatMoney(r.used)]) }}>
            <BarsChart data={rows.map((r) => ({ c: engine.categoryName(r.categoryId), planejado: r.planned, realizado: r.used }))} xKey="c" series={[{ key: "planejado", label: "Planejado", color: C.third }, { key: "realizado", label: "Realizado", color: C.expense }]} />
          </ChartCard>
        </>
      )}
    </>
  );
}
