"use client";

import * as React from "react";
import { useFinance } from "@/components/providers";
import { PageHeader, Card, CardHeader, Tabs, Money, Field, Input, Stat, Badge, cn } from "@/components/ui";
import { MoneyInput } from "@/components/forms/fields";
import { ChartCard, TrendChart, C } from "@/components/charts";
import { defaultAssumptions, project, type ProjectionAssumptions, type Scenario } from "@/lib/finance/planning";
import { addMonthsToKey, monthLabel, monthRange, monthTitle } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

export default function PlanningPage() {
  const { engine } = useFinance();
  const [horizon, setHorizon] = React.useState<"3" | "6" | "12">("6");
  const [a, setA] = React.useState<ProjectionAssumptions>(() => defaultAssumptions(engine));
  const [scenario, setScenario] = React.useState<Scenario>("realistic");
  const h = Number(horizon);
  const runs = { optimistic: project(engine, h, a, "optimistic"), realistic: project(engine, h, a, "realistic"), pessimistic: project(engine, h, a, "pessimistic") };
  const rows = runs[scenario];
  const past = monthRange(addMonthsToKey(engine.currentMonth, -5), addMonthsToKey(engine.currentMonth, -1));
  const realizedSeries = past.map((m) => ({ m: monthLabel(m, true), realizado: [...engine.dailyBalance(m)].pop()?.balance ?? null }));
  const chart = [
    ...realizedSeries.map((r) => ({ ...r, otimista: null, realista: null, pessimista: null })),
    { m: monthLabel(engine.currentMonth, true) + " (hoje)", realizado: engine.totalBalance, otimista: engine.totalBalance, realista: engine.totalBalance, pessimista: engine.totalBalance },
    ...runs.realistic.map((r, i) => ({ m: monthLabel(r.month, true), realizado: null, otimista: runs.optimistic[i].endBalance, realista: r.endBalance, pessimista: runs.pessimistic[i].endBalance })),
  ];
  const set = (k: keyof ProjectionAssumptions) => (v: number | null) => setA((s) => ({ ...s, [k]: v ?? 0 }));
  const last = (s: Scenario) => runs[s][runs[s].length - 1]?.endBalance ?? 0;

  return (
    <>
      <PageHeader title="Planejamento financeiro" description="Projeção de saldo para 3, 6 e 12 meses com cenários e premissas editáveis." actions={<Tabs value={horizon} onChange={setHorizon} items={[{ value: "3", label: "3 meses" }, { value: "6", label: "6 meses" }, { value: "12", label: "12 meses" }]} />} />
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-3 mb-4">
        {(["pessimistic", "realistic", "optimistic"] as Scenario[]).map((s) => (
          <button key={s} onClick={() => setScenario(s)} className="text-left">
            <Stat label={`Cenário ${s === "optimistic" ? "otimista" : s === "realistic" ? "realista" : "pessimista"}`} value={<Money value={last(s)} className={cn(last(s) < 0 && "text-negative")} />} sub={<span className={cn(scenario === s && "text-brand font-medium")}>{scenario === s ? "Selecionado · " : ""}saldo em {monthLabel(addMonthsToKey(engine.currentMonth, h))}</span>} />
          </button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] mb-4">
        <ChartCard title="Saldo realizado e projetado" description="Linha sólida: realizado (fim de cada mês). Tracejadas: projeções por cenário."
          table={{ columns: ["Mês", "Realizado", "Pessimista", "Realista", "Otimista"], rows: chart.map((c) => [c.m, c.realizado !== null ? formatMoney(c.realizado) : "—", c.pessimista !== null ? formatMoney(c.pessimista) : "—", c.realista !== null ? formatMoney(c.realista) : "—", c.otimista !== null ? formatMoney(c.otimista) : "—"]) }}>
          <TrendChart data={chart} xKey="m" area={false} height={300} series={[{ key: "realizado", label: "Realizado", color: C.income }, { key: "pessimista", label: "Pessimista", color: C.expense, dashed: true }, { key: "realista", label: "Realista", color: C.third, dashed: true }, { key: "otimista", label: "Otimista", color: C.fourth, dashed: true }]} />
        </ChartCard>
        <Card>
          <CardHeader title="Premissas" description="Valores estimados — ajuste conforme sua realidade" />
          <div className="px-5 pb-5 space-y-4">
            <Field label="Despesas variáveis por mês" hint="Padrão: média dos últimos 3 meses de gastos não fixos"><MoneyInput value={a.variableExpenseMonthly} onChange={set("variableExpenseMonthly")} /></Field>
            <Field label="Receitas extras por mês" hint="Além das receitas já lançadas e recorrentes"><MoneyInput value={a.extraIncomeMonthly} onChange={set("extraIncomeMonthly")} /></Field>
            <Field label="Aportes planejados por mês" hint="Padrão: soma dos aportes necessários das metas"><MoneyInput value={a.plannedContributionMonthly} onChange={set("plannedContributionMonthly")} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Variação receitas (%)"><Input type="number" min={0} max={100} value={a.incomeChangePct} onChange={(e) => setA((s) => ({ ...s, incomeChangePct: Number(e.target.value) || 0 }))} /></Field>
              <Field label="Variação despesas (%)"><Input type="number" min={0} max={100} value={a.expenseChangePct} onChange={(e) => setA((s) => ({ ...s, expenseChangePct: Number(e.target.value) || 0 }))} /></Field>
            </div>
            <p className="text-xs text-fg-3">Otimista: receitas +{a.incomeChangePct}% e variáveis −{a.expenseChangePct}%. Pessimista: receitas −{a.incomeChangePct}% e despesas +{a.expenseChangePct}%.</p>
          </div>
        </Card>
      </div>
      <Card className="overflow-hidden">
        <CardHeader title={`Detalhamento · cenário ${scenario === "optimistic" ? "otimista" : scenario === "realistic" ? "realista" : "pessimista"}`} description={<>Saldo de partida (realizado hoje): <Money value={engine.totalBalance} /> · <Badge tone="info">Previsto</Badge> valores projetados, não realizados</>} />
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full text-sm min-w-[880px]">
            <thead><tr className="text-xs text-fg-3 border-y border-border">{["Mês", "Receitas previstas", "Receitas extras", "Despesas lançadas/recorrentes", "Faturas de cartão", "Dívidas", "Variáveis (estim.)", "Aportes", "Resultado", "Saldo final"].map((x, i) => <th key={x} className={cn("font-medium py-2 px-3", i ? "text-right" : "text-left")}>{x}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.month} className="border-b border-border/60">
                  <td className="py-2 px-3">{monthTitle(r.month)}{r.month === engine.currentMonth && <span className="text-[11px] text-fg-3"> (restante)</span>}</td>
                  <td className="py-2 px-3 text-right"><Money value={r.incomeKnown} /></td>
                  <td className="py-2 px-3 text-right"><Money value={r.incomeExtra} /></td>
                  <td className="py-2 px-3 text-right"><Money value={-r.fixedExpenses} /></td>
                  <td className="py-2 px-3 text-right"><Money value={-r.invoices} /></td>
                  <td className="py-2 px-3 text-right"><Money value={-r.debts} /></td>
                  <td className="py-2 px-3 text-right italic text-fg-2"><Money value={-r.variable} /></td>
                  <td className="py-2 px-3 text-right"><Money value={-r.contributions} /></td>
                  <td className="py-2 px-3 text-right"><Money value={r.net} tone="auto" signed /></td>
                  <td className={cn("py-2 px-3 text-right font-semibold", r.endBalance < 0 && "text-negative")}><Money value={r.endBalance} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-fg-3 px-5 py-3">Considera: receitas e despesas pendentes já lançadas, ocorrências futuras de recorrências e assinaturas, parcelas de cartão já contratadas (faturas), parcelas de dívidas, aportes planejados e metas. Valores em itálico são estimativas pelas premissas. Esta projeção não é garantia de resultado.</p>
      </Card>
      <p className="sr-only">{formatMoney(0)}</p>
    </>
  );
}
