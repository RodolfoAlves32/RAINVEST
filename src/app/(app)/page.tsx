"use client";

import * as React from "react";
import Link from "next/link";
import { Wallet, Landmark, TrendingUp, TrendingDown, Scale, LineChart as LineIcon, FileMinus, AlertTriangle, CalendarClock, Percent, PiggyBank, Target, ArrowRight } from "lucide-react";
import { useFinance } from "@/components/providers";
import { useForms } from "@/components/forms/form-host";
import { Card, CardHeader, Money, Stat, Delta, Badge, PageHeader, EmptyState, Button, Progress, cn } from "@/components/ui";
import { ChartCard, BarsChart, TrendChart, RankBars, C } from "@/components/charts";
import { addMonthsToKey, monthLabel, monthRange, formatDate, diffDays, monthKey } from "@/lib/dates";
import { formatMoney, formatPercent } from "@/lib/money";
import { INVESTMENT_TYPE_LABEL } from "@/lib/finance/investments";

export default function DashboardPage() {
  const { data, engine } = useFinance();
  const { open } = useForms();
  const cur = engine.current;
  const prev = engine.previous;
  const months = monthRange(addMonthsToKey(engine.currentMonth, -11), engine.currentMonth);
  const upcoming = engine.upcoming(30);
  const overdue = upcoming.filter((u) => u.overdue && u.kind !== "income");
  const pending = upcoming.filter((u) => !u.overdue && u.kind !== "income" && monthKey(u.date) === engine.currentMonth);
  const isEmpty = data.accounts.length === 0 && data.transactions.length === 0;

  const flow = months.map((m) => { const s = engine.monthStats(m); return { m: monthLabel(m, true), receitas: s.income, despesas: s.expense, fixas: s.fixed, variaveis: s.variable }; });
  const cash = engine.cashFlow(months).map((r) => ({ m: monthLabel(r.month, true), entradas: r.inflow, saidas: r.outflow, saldo: r.net }));
  const nw = engine.netWorthHistory(12).map((r) => ({ m: monthLabel(r.month, true), patrimonio: r.net, estimado: r.estimated ? 1 : 0 }));
  const daily = engine.dailyBalance(engine.currentMonth).map((d) => ({ d: d.date.slice(8, 10), saldo: d.balance }));
  const cats = [...cur.byCategory.entries()].map(([id, v]) => ({ label: engine.categoryName(id), value: v, color: engine.categoryColor(id) }));
  const invByType = new Map<string, number>();
  engine.positions.forEach((p) => p.currentValue > 0 && invByType.set(p.investment.type, (invByType.get(p.investment.type) ?? 0) + p.currentValue));
  const invItems = [...invByType.entries()].map(([t, v]) => ({ label: INVESTMENT_TYPE_LABEL[t as keyof typeof INVESTMENT_TYPE_LABEL], value: v }));
  const invoices = engine.cards.filter((c) => c.card.active).map((c) => ({ c, inv: c.invoices.find((i) => i.remaining > 0 && (i.status === "closed" || i.status === "overdue")) ?? c.openInvoice }));

  if (isEmpty) {
    return (
      <>
        <PageHeader title={`Olá, ${data.user.name.split(" ")[0]}`} description="Vamos montar sua visão financeira." />
        <Card className="p-2">
          <EmptyState icon={Wallet} title="Comece cadastrando suas contas" description="Cadastre suas contas bancárias e carteiras com o saldo atual. Em seguida registre receitas, despesas e cartões: todos os indicadores serão calculados automaticamente."
            action={<div className="flex flex-wrap gap-2 justify-center"><Button onClick={() => open({ type: "account" })}>Cadastrar conta</Button><Link href="/importacao"><Button variant="secondary">Importar extrato</Button></Link></div>} />
        </Card>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Visão geral" description={`Situação consolidada · ${monthLabel(engine.currentMonth)}`} />

      {(overdue.length > 0 || engine.forecastEndOfMonth < 0) && (
        <div className="mb-5 flex flex-col gap-2">
          {overdue.length > 0 && (
            <Link href="/pendencias" className="flex items-center gap-3 rounded-xl border border-critical/30 bg-critical/5 px-4 py-3 text-sm">
              <AlertTriangle className="size-4 text-critical shrink-0" />
              <span className="flex-1 text-fg">{overdue.length} conta(s) vencida(s) somando <Money value={overdue.reduce((s, o) => s + o.amount, 0)} className="font-semibold" /></span>
              <ArrowRight className="size-4 text-fg-3" />
            </Link>
          )}
          {engine.forecastEndOfMonth < 0 && (
            <div className="flex items-center gap-3 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-sm">
              <AlertTriangle className="size-4 text-warning shrink-0" />
              <span className="text-fg">Saldo previsto para o fim do mês está negativo: <Money value={engine.forecastEndOfMonth} className="font-semibold" /></span>
            </div>
          )}
        </div>
      )}

      {/* indicadores principais */}
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 mb-4">
        <Card className="p-5 sm:col-span-2 xl:col-span-2 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[12px] font-medium uppercase tracking-wide text-fg-3">Saldo disponível</p>
              <p className="text-3xl sm:text-4xl font-semibold tracking-tight mt-2"><Money value={engine.totalBalance} /></p>
            </div>
            <Wallet className="size-5 text-brand" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-4 border-t border-border">
            <div><p className="text-xs text-fg-3">Previsto p/ fim do mês</p><Money value={engine.forecastEndOfMonth} className={cn("text-sm font-medium", engine.forecastEndOfMonth < 0 && "text-negative")} /></div>
            <div><p className="text-xs text-fg-3">Patrimônio líquido</p><Money value={engine.netWorth} className="text-sm font-medium" /></div>
            <div className="hidden sm:block"><p className="text-xs text-fg-3">Total investido</p><Money value={engine.totalInvested} className="text-sm font-medium" /></div>
          </div>
        </Card>
        <Stat label="Receitas do mês" icon={TrendingUp} tone="positive" value={<Money value={cur.income} />} sub={<><Delta current={cur.income} previous={prev.income} /> {cur.incomeExpected > cur.income && <span className="block">Previsto: {formatMoney(cur.incomeExpected)}</span>}</>} />
        <Stat label="Despesas do mês" icon={TrendingDown} tone="negative" value={<Money value={cur.expense} />} sub={<><Delta current={cur.expense} previous={prev.expense} invert />{cur.expenseExpected > cur.expense && <span className="block">Previsto: {formatMoney(cur.expenseExpected)}</span>}</>} />
      </div>

      <div className="grid gap-4 grid-cols-2 md:grid-cols-3 2xl:grid-cols-6 mb-6">
        <Stat label="Resultado do mês" icon={Scale} value={<Money value={cur.result} tone="auto" signed />} sub={`Mês anterior: ${formatMoney(prev.result)}`} />
        <Stat label="Taxa de economia" icon={PiggyBank} value={<span className="num">{cur.income ? formatPercent(cur.savingsRate) : "—"}</span>} sub={prev.income ? `Anterior: ${formatPercent(prev.savingsRate)}` : "Sem receitas no mês anterior"} />
        <Stat label="Renda comprometida" icon={Percent} tone={engine.committedPct > 50 ? "warning" : undefined} value={<span className="num">{cur.incomeExpected ? formatPercent(engine.committedPct) : "—"}</span>} sub="Fixas + dívidas + faturas" />
        <Stat label="Total investido" icon={LineIcon} value={<Money value={engine.totalInvested} />} sub={`Custo: ${formatMoney(engine.totalInvestedCost)}`} />
        <Stat label="Total de dívidas" icon={FileMinus} value={<Money value={engine.liabilities} />} sub={`Cartões ${formatMoney(engine.cardsUsed)}`} />
        <Stat label="Contas pendentes" icon={CalendarClock} tone={overdue.length ? "warning" : undefined} value={<Money value={pending.reduce((s, p) => s + p.amount, 0)} />} sub={`${pending.length} a vencer · ${overdue.length} vencida(s)`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3 mb-4">
        <ChartCard className="lg:col-span-2" title="Receitas × despesas" description="Valores realizados nos últimos 12 meses (cartão pelo mês da fatura)"
          table={{ columns: ["Mês", "Receitas", "Despesas"], rows: flow.map((r) => [r.m, formatMoney(r.receitas), formatMoney(r.despesas)]) }}
          empty={flow.every((r) => !r.receitas && !r.despesas)}>
          <BarsChart data={flow} xKey="m" series={[{ key: "receitas", label: "Receitas", color: C.income }, { key: "despesas", label: "Despesas", color: C.expense }]} />
        </ChartCard>
        <ChartCard title="Gastos por categoria" description={monthLabel(engine.currentMonth)} empty={!cats.length}
          table={{ columns: ["Categoria", "Valor"], rows: cats.map((c) => [c.label, formatMoney(c.value)]) }}>
          <RankBars items={cats} max={7} color={C.expense} />
        </ChartCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3 mb-4">
        <Card className="lg:col-span-1">
          <CardHeader title="Próximos vencimentos" description="Próximos 30 dias e vencidos" action={<Link href="/pendencias" className="text-xs text-brand">Ver todos</Link>} />
          {upcoming.length === 0 ? <EmptyState title="Nada a vencer" description="Nenhuma conta pendente nos próximos 30 dias." className="py-8" /> : (
            <ul className="px-2 pb-3 max-h-80 overflow-y-auto scroll-thin">
              {upcoming.slice(0, 12).map((u) => {
                const days = diffDays(engine.today, u.date);
                return (
                  <li key={u.id} className="flex items-center gap-3 px-3 py-2 rounded-lg hover:bg-surface-2">
                    <div className={cn("w-11 shrink-0 text-center rounded-md py-1 text-[11px] font-medium num", u.overdue ? "bg-critical/10 text-critical" : days <= 3 ? "bg-warning/10 text-warning" : "bg-surface-2 text-fg-2")}>
                      {formatDate(u.date).slice(0, 5)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-fg truncate">{u.title}</p>
                      <p className="text-[11px] text-fg-3">{u.overdue ? `Vencida há ${-days} dia(s)` : days === 0 ? "Vence hoje" : `Em ${days} dia(s)`}{u.kind === "income" && " · a receber"}</p>
                    </div>
                    <Money value={u.kind === "income" ? u.amount : -u.amount} className={cn("text-sm", u.kind === "income" ? "text-positive" : "text-fg")} />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <ChartCard className="lg:col-span-2" title="Evolução do patrimônio líquido" description="Ativos − passivos. Meses sem registro mensal são estimados pelo histórico de lançamentos."
          table={{ columns: ["Mês", "Patrimônio líquido"], rows: nw.map((r) => [r.m + (r.estimado ? " (estimado)" : ""), formatMoney(r.patrimonio)]) }}>
          <TrendChart data={nw} xKey="m" series={[{ key: "patrimonio", label: "Patrimônio líquido", color: C.income }]} />
        </ChartCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 mb-4">
        <ChartCard title="Fluxo de caixa mensal" description="Entradas e saídas efetivas nas contas (sem transferências internas)"
          table={{ columns: ["Mês", "Entradas", "Saídas", "Saldo"], rows: cash.map((r) => [r.m, formatMoney(r.entradas), formatMoney(r.saidas), formatMoney(r.saldo)]) }}
          empty={cash.every((r) => !r.entradas && !r.saidas)}>
          <BarsChart data={cash} xKey="m" series={[{ key: "entradas", label: "Entradas", color: C.income }, { key: "saidas", label: "Saídas", color: C.expense }]} />
        </ChartCard>
        <ChartCard title="Evolução do saldo" description={`Saldo total diário · ${monthLabel(engine.currentMonth)}`}
          table={{ columns: ["Dia", "Saldo"], rows: daily.map((r) => [r.d, formatMoney(r.saldo)]) }}>
          <TrendChart data={daily} xKey="d" series={[{ key: "saldo", label: "Saldo", color: C.third }]} />
        </ChartCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3 mb-4">
        <ChartCard title="Despesas fixas × variáveis" description="Últimos 12 meses" empty={flow.every((r) => !r.fixas && !r.variaveis)}
          table={{ columns: ["Mês", "Fixas", "Variáveis"], rows: flow.map((r) => [r.m, formatMoney(r.fixas), formatMoney(r.variaveis)]) }}>
          <BarsChart data={flow} xKey="m" stacked height={220} series={[{ key: "fixas", label: "Fixas", color: C.third }, { key: "variaveis", label: "Variáveis", color: C.expense }]} />
        </ChartCard>
        <ChartCard title="Distribuição dos investimentos" description="Por classe de ativo, valor atual" empty={!invItems.length}
          table={{ columns: ["Classe", "Valor"], rows: invItems.map((i) => [i.label, formatMoney(i.value)]) }}>
          <RankBars items={invItems} color={C.fourth} />
        </ChartCard>
        <Card>
          <CardHeader title="Faturas dos cartões" action={<Link href="/cartoes" className="text-xs text-brand">Cartões</Link>} />
          {invoices.length === 0 ? <EmptyState icon={Target} title="Nenhum cartão cadastrado" className="py-8" action={<Button size="sm" variant="secondary" onClick={() => open({ type: "card" })}>Cadastrar cartão</Button>} /> : (
            <ul className="px-5 pb-4 space-y-4">
              {invoices.map(({ c, inv }) => (
                <li key={c.card.id}>
                  <div className="flex justify-between text-sm">
                    <span className="flex items-center gap-2 text-fg"><span className="size-2 rounded-full" style={{ background: c.card.color }} />{c.card.name}</span>
                    <Money value={inv?.remaining ?? 0} className="font-medium" />
                  </div>
                  <div className="flex justify-between text-[11px] text-fg-3 mt-0.5 mb-1.5">
                    <span>{inv ? `Vence ${formatDate(inv.due)}` : "—"} {inv?.status === "overdue" && <Badge tone="critical">Vencida</Badge>}{inv?.status === "closed" && <Badge tone="warning">Fechada</Badge>}{inv?.status === "open" && <Badge>Aberta</Badge>}</span>
                    <span>Limite {formatPercent(c.usedPct, 0)} usado</span>
                  </div>
                  <Progress value={c.usedPct} tone={c.usedPct > 90 ? "critical" : c.usedPct > 70 ? "warning" : "brand"} label={`Limite usado ${c.card.name}`} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="Contas" action={<Link href="/contas" className="text-xs text-brand">Gerenciar</Link>} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 px-5 pb-5">
          {engine.activeAccounts.map((a) => (
            <div key={a.id} className="rounded-lg border border-border p-3 flex items-center gap-3">
              <div className="size-9 rounded-lg grid place-items-center shrink-0" style={{ background: `${a.color}22`, color: a.color }}><Landmark className="size-4" /></div>
              <div className="min-w-0"><p className="text-sm text-fg truncate">{a.name}</p><Money value={engine.balances.get(a.id) ?? 0} className={cn("text-sm font-medium", (engine.balances.get(a.id) ?? 0) < 0 && "text-negative")} /></div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
