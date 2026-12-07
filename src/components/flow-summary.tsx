"use client";

import Link from "next/link";
import { Tags } from "lucide-react";
import { useFinance } from "@/components/providers";
import { Stat, Money, Delta, Button } from "@/components/ui";
import { ChartCard, BarsChart, RankBars, C } from "@/components/charts";
import { addMonthsToKey, monthLabel, monthRange } from "@/lib/dates";
import { formatMoney, formatPercent } from "@/lib/money";

/** Resumo do mês para Receitas ou Despesas. */
export function FlowSummary({ kind }: { kind: "income" | "expense" }) {
  const { engine } = useFinance();
  const cur = engine.current, prev = engine.previous;
  const isInc = kind === "income";
  const realized = isInc ? cur.income : cur.expense;
  const expected = isInc ? cur.incomeExpected : cur.expenseExpected;
  const byCat = isInc ? cur.incomeByCategory : cur.byCategory;
  const items = [...byCat.entries()].map(([id, v]) => ({ label: engine.categoryName(id), value: v, color: engine.categoryColor(id) }));
  const months = monthRange(addMonthsToKey(engine.currentMonth, -5), engine.currentMonth);
  const hist = months.map((m) => { const s = engine.monthStats(m); return { m: monthLabel(m, true), realizado: isInc ? s.income : s.expense, previsto: (isInc ? s.incomeExpected - s.income : s.expenseExpected - s.expense) }; });
  const essential = cur.essential;
  return (
    <>
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-4">
        <Stat label={isInc ? "Recebido no mês" : "Pago no mês"} value={<Money value={realized} />} sub={<Delta current={realized} previous={isInc ? prev.income : prev.expense} invert={!isInc} />} />
        <Stat label={isInc ? "A receber no mês" : "A pagar no mês"} value={<Money value={expected - realized} />} sub={`Total previsto ${formatMoney(expected)}`} />
        {isInc ? (
          <>
            <Stat label="Média 3 meses" value={<Money value={Math.round([1, 2, 3].reduce((s, i) => s + engine.monthStats(addMonthsToKey(engine.currentMonth, -i)).income, 0) / 3)} />} />
            <Stat label="Recorrentes ativas" value={<span className="num">{engine.data.recurrences.filter((r) => r.kind === "income" && r.status === "active").length}</span>} sub="Geradas automaticamente" />
          </>
        ) : (
          <>
            <Stat label="Fixas × variáveis" value={<span className="num text-lg"><Money value={cur.fixed} /> <span className="text-fg-3 text-sm">/</span> <Money value={cur.variable} /></span>} />
            <Stat label="Essenciais" value={<Money value={essential} />} sub={realized ? `${formatPercent((essential / realized) * 100)} das despesas` : undefined} />
          </>
        )}
      </div>
      <div className="grid gap-4 lg:grid-cols-2 mb-6">
        <ChartCard title={isInc ? "Receitas por origem" : "Despesas por categoria"} description={monthLabel(engine.currentMonth)} empty={!items.length}
          action={<Link href="/configuracoes#categorias"><Button variant="ghost" size="sm"><Tags className="size-3.5" /> Categorias</Button></Link>}
          table={{ columns: ["Categoria", "Valor"], rows: items.map((i) => [i.label, formatMoney(i.value)]) }}>
          <RankBars items={items} max={7} color={isInc ? C.income : C.expense} />
        </ChartCard>
        <ChartCard title="Últimos 6 meses" description="Realizado e pendente" table={{ columns: ["Mês", "Realizado", "Pendente"], rows: hist.map((h) => [h.m, formatMoney(h.realizado), formatMoney(h.previsto)]) }}>
          <BarsChart data={hist} xKey="m" stacked height={220} series={[{ key: "realizado", label: "Realizado", color: isInc ? C.income : C.expense }, { key: "previsto", label: "Pendente", color: C.third }]} />
        </ChartCard>
      </div>
    </>
  );
}
