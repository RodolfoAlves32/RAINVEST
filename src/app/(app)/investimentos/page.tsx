"use client";

import * as React from "react";
import { toast } from "sonner";
import { Plus, LineChart as LineIcon, Pencil, Trash2, ArrowDownToLine, ArrowUpFromLine, Coins, RefreshCw, Info } from "lucide-react";
import { useFinance } from "@/components/providers";
import { useForms } from "@/components/forms/form-host";
import { PageHeader, Card, CardHeader, Button, Money, Badge, Stat, EmptyState, RowMenu, Tabs, Modal, useConfirm, cn } from "@/components/ui";
import { ChartCard, BarsChart, TrendChart, RankBars, C } from "@/components/charts";
import { INVESTMENT_TYPE_LABEL, valueAt, type Position } from "@/lib/finance/investments";
import { addMonthsToKey, endOfMonth, formatDate, monthLabel, monthRange } from "@/lib/dates";
import { formatMoney, formatPercent } from "@/lib/money";
import { LIQUIDITY_LABEL } from "@/lib/labels";
import { api, errorMessage, request } from "@/lib/client/api";

type Bench = Record<string, { available: boolean; value?: number; source: string; error?: string }>;

export default function InvestmentsPage() {
  const { data, engine } = useFinance();
  const { open } = useForms();
  const confirm = useConfirm();
  const [view, setView] = React.useState<"active" | "closed">("active");
  const [detail, setDetail] = React.useState<Position | null>(null);
  const [bench, setBench] = React.useState<Bench | null>(null);
  const [benchLoading, setBenchLoading] = React.useState(false);
  const positions = engine.positions.filter((p) => (view === "active" ? p.investment.active : !p.investment.active));
  const active = engine.positions.filter((p) => p.investment.active);
  const totalCost = active.reduce((s, p) => s + p.costBasis, 0);
  const totalValue = engine.totalInvested;
  const profit = totalValue - totalCost;
  const income12 = data.investmentMovements.filter((m) => m.kind === "income" && m.date >= `${addMonthsToKey(engine.currentMonth, -11)}-01`).reduce((s, m) => s + m.amount, 0);
  const totalReturn = active.reduce((s, p) => s + p.totalReturn, 0);
  const firstDate = data.investmentMovements.map((m) => m.date).sort()[0];

  const byType = new Map<string, number>();
  active.forEach((p) => byType.set(p.investment.type, (byType.get(p.investment.type) ?? 0) + p.currentValue));
  const months = monthRange(addMonthsToKey(engine.currentMonth, -11), engine.currentMonth);
  const evolution = months.map((m) => {
    const end = m === engine.currentMonth ? engine.today : endOfMonth(m);
    const value = m === engine.currentMonth ? totalValue : data.investments.reduce((s, i) => s + valueAt(i, data.investmentMovements, data.valuations, end), 0);
    const cost = data.investmentMovements.filter((mv) => mv.date <= end && mv.kind !== "income").reduce((s, mv) => s + (mv.kind === "buy" ? mv.amount : -mv.amount), 0);
    return { m: monthLabel(m, true), valor: value, aplicado: Math.max(cost, 0) };
  });
  const passive = months.map((m) => ({ m: monthLabel(m, true), proventos: data.investmentMovements.filter((mv) => mv.kind === "income" && mv.date.startsWith(m)).reduce((s, mv) => s + mv.amount, 0) }));

  async function loadBench() {
    if (!firstDate) return;
    setBenchLoading(true);
    try { setBench(await request<Bench>("GET", `/api/market/indices?from=${firstDate}&to=${engine.today}`)); }
    catch (e) { toast.error(errorMessage(e)); } finally { setBenchLoading(false); }
  }
  async function remove(p: Position) {
    if (!(await confirm({ title: `Excluir ${p.investment.name}?`, description: "O investimento, suas movimentações e os lançamentos de aporte/resgate vinculados nas contas serão excluídos. Os saldos das contas serão recalculados. Para encerrar a posição mantendo o histórico, registre o resgate e desative.", confirmLabel: "Excluir", danger: true }))) return;
    try {
      for (const m of p.movements) await request("DELETE", `/api/r/investment_movements/${m.id}`);
      await api.remove("investments", p.investment.id);
      toast.success("Investimento excluído");
    } catch (e) { toast.error(errorMessage(e)); }
  }

  return (
    <>
      <PageHeader title="Investimentos" description="Carteira pelo custo médio. Preços e valores são atualizados manualmente — nenhuma cotação é exibida sem fonte."
        actions={<Button onClick={() => open({ type: "investment" })}><Plus className="size-4" /> Investimento</Button>} />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-5 mb-4">
        <Stat label="Valor atual" value={<Money value={totalValue} />} />
        <Stat label="Valor aplicado" value={<Money value={totalCost} />} />
        <Stat label="Rentabilidade" value={<Money value={profit} tone="auto" signed />} sub={totalCost ? formatPercent((profit / totalCost) * 100) : undefined} />
        <Stat label="Retorno total" value={<Money value={totalReturn} tone="auto" signed />} sub="Inclui realizado e proventos" />
        <Stat label="Renda passiva (12m)" value={<Money value={income12} />} sub={`Média ${formatMoney(Math.round(income12 / 12))}/mês`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3 mb-4">
        <ChartCard className="lg:col-span-2" title="Evolução patrimonial da carteira" description="Valor atual (última avaliação registrada em cada mês) e valor aplicado líquido"
          table={{ columns: ["Mês", "Valor", "Aplicado"], rows: evolution.map((e) => [e.m, formatMoney(e.valor), formatMoney(e.aplicado)]) }} empty={!data.investmentMovements.length}>
          <TrendChart data={evolution} xKey="m" series={[{ key: "valor", label: "Valor", color: C.fourth }, { key: "aplicado", label: "Aplicado", color: C.third, dashed: true }]} area={false} />
        </ChartCard>
        <ChartCard title="Distribuição da carteira" description="Por classe de ativo" empty={!byType.size}
          table={{ columns: ["Classe", "Valor"], rows: [...byType.entries()].map(([t, v]) => [INVESTMENT_TYPE_LABEL[t as keyof typeof INVESTMENT_TYPE_LABEL], formatMoney(v)]) }}>
          <RankBars items={[...byType.entries()].map(([t, v]) => ({ label: INVESTMENT_TYPE_LABEL[t as keyof typeof INVESTMENT_TYPE_LABEL], value: v }))} color={C.fourth} />
        </ChartCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 mb-4">
        <ChartCard title="Renda passiva" description="Dividendos e rendimentos recebidos por mês" empty={passive.every((p) => !p.proventos)}
          table={{ columns: ["Mês", "Proventos"], rows: passive.map((p) => [p.m, formatMoney(p.proventos)]) }}>
          <BarsChart data={passive} xKey="m" series={[{ key: "proventos", label: "Proventos", color: C.income }]} height={220} />
        </ChartCard>
        <Card>
          <CardHeader title="Comparação com indicadores" description={firstDate ? `Desde ${formatDate(firstDate)} (primeira movimentação)` : "Registre movimentações para comparar"}
            action={<Button size="sm" variant="secondary" onClick={loadBench} loading={benchLoading} disabled={!firstDate}><RefreshCw className="size-3.5" /> Consultar</Button>} />
          <div className="px-5 pb-5 space-y-3 text-sm">
            <div className="flex justify-between border-b border-border pb-2"><span className="text-fg-2">Carteira (retorno simples sobre o aplicado)</span><span className="num font-medium">{totalCost ? formatPercent(((profit + active.reduce((s, p) => s + p.income + p.realizedGain, 0)) / Math.max(active.reduce((s, p) => s + p.totalContributed, 0), 1)) * 100, 2) : "—"}</span></div>
            {bench ? (["cdi", "ipca", "ibovespa"] as const).map((k) => (
              <div key={k} className="flex justify-between"><span className="text-fg-2">{k === "cdi" ? "CDI" : k === "ipca" ? "IPCA" : "Ibovespa"} <span className="text-[11px] text-fg-3">· {bench[k]?.source}</span></span>
                <span className="num font-medium">{bench[k]?.available ? formatPercent(bench[k].value ?? 0, 2) : <span className="text-fg-3 font-normal">indisponível</span>}</span></div>
            )) : <p className="text-xs text-fg-3 flex gap-2"><Info className="size-4 shrink-0" />CDI e IPCA são consultados na API pública do Banco Central (SGS). Ibovespa requer BRAPI_TOKEN no servidor. O retorno da carteira é simples (não ponderado no tempo) e serve apenas como referência.</p>}
          </div>
        </Card>
      </div>

      <Tabs className="mb-4" value={view} onChange={setView} items={[{ value: "active", label: "Posições ativas", count: active.length }, { value: "closed", label: "Encerradas", count: engine.positions.length - active.length }]} />
      <Card className="overflow-hidden">
        {positions.length === 0 ? <EmptyState icon={LineIcon} title="Nenhum investimento" description="Registre Tesouro Direto, CDB, LCI/LCA, ações, FIIs, ETFs, fundos, cripto, previdência e outros." action={view === "active" && <Button onClick={() => open({ type: "investment" })}>Adicionar investimento</Button>} /> : (
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full text-sm min-w-[860px]">
              <thead><tr className="text-xs text-fg-3 border-b border-border">
                {["Ativo", "Tipo", "Qtd.", "Preço médio", "Aplicado", "Valor atual", "Rentabilidade", "Proventos", ""].map((h, i) => <th key={i} className={cn("font-medium py-2.5 px-4", i > 1 ? "text-right" : "text-left")}>{h}</th>)}
              </tr></thead>
              <tbody>
                {positions.map((p) => (
                  <tr key={p.investment.id} className="border-b border-border/70 hover:bg-surface-2/50 cursor-pointer" onClick={() => setDetail(p)}>
                    <td className="py-2.5 px-4"><p className="font-medium">{p.investment.ticker || p.investment.name}</p><p className="text-xs text-fg-3 truncate max-w-56">{p.investment.ticker ? p.investment.name : p.investment.institution}{p.investment.maturity_date ? ` · vence ${formatDate(p.investment.maturity_date)}` : ""}</p></td>
                    <td className="py-2.5 px-4"><Badge>{INVESTMENT_TYPE_LABEL[p.investment.type]}</Badge></td>
                    <td className="py-2.5 px-4 text-right num">{p.investment.valuation_mode === "quantity" ? p.quantity.toLocaleString("pt-BR", { maximumFractionDigits: 8 }) : "—"}</td>
                    <td className="py-2.5 px-4 text-right">{p.avgPrice !== null && p.investment.valuation_mode === "quantity" ? <Money value={Math.round(p.avgPrice)} /> : "—"}</td>
                    <td className="py-2.5 px-4 text-right"><Money value={p.costBasis} /></td>
                    <td className="py-2.5 px-4 text-right"><Money value={p.currentValue} className="font-medium" /><p className="text-[11px] text-fg-3">{p.investment.value_updated_at ? `atualizado ${formatDate(p.investment.value_updated_at)}` : "sem avaliação"}</p></td>
                    <td className="py-2.5 px-4 text-right"><Money value={p.profit} tone="auto" signed /><p className={cn("text-[11px] num", p.profit >= 0 ? "text-positive" : "text-negative")}>{formatPercent(p.profitPct, 2)}</p></td>
                    <td className="py-2.5 px-4 text-right"><Money value={p.income} /></td>
                    <td className="py-2.5 px-2" onClick={(e) => e.stopPropagation()}>
                      <RowMenu items={[
                        { label: "Aporte / compra", icon: ArrowDownToLine, onSelect: () => open({ type: "movement", investmentId: p.investment.id, kind: "buy" }) },
                        { label: "Resgate / venda", icon: ArrowUpFromLine, onSelect: () => open({ type: "movement", investmentId: p.investment.id, kind: "sell" }) },
                        { label: "Registrar proventos", icon: Coins, onSelect: () => open({ type: "movement", investmentId: p.investment.id, kind: "income" }) },
                        { label: "Atualizar valor / preço", icon: RefreshCw, onSelect: () => open({ type: "valuation", entity: "investment", id: p.investment.id }) },
                        { label: "Editar", icon: Pencil, onSelect: () => open({ type: "investment", inv: p.investment }) },
                        { label: "Excluir", icon: Trash2, danger: true, onSelect: () => remove(p) },
                      ]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={!!detail} onOpenChange={(o) => !o && setDetail(null)} title={detail?.investment.name ?? ""} description={detail ? `${INVESTMENT_TYPE_LABEL[detail.investment.type]} · ${detail.investment.institution || "—"} · liquidez ${LIQUIDITY_LABEL[detail.investment.liquidity] ?? detail.investment.liquidity}` : ""} size="lg">
        {detail && (() => {
          const p = engine.positions.find((x) => x.investment.id === detail.investment.id) ?? detail;
          const vals = data.valuations.filter((v) => v.entity === "investment" && v.entity_id === p.investment.id);
          return (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                <div><p className="text-xs text-fg-3">Aportado</p><Money value={p.totalContributed} /></div>
                <div><p className="text-xs text-fg-3">Resgatado</p><Money value={p.totalWithdrawn} /></div>
                <div><p className="text-xs text-fg-3">Ganho realizado</p><Money value={p.realizedGain} tone="auto" /></div>
                <div><p className="text-xs text-fg-3">Aquisição</p>{formatDate(p.investment.acquisition_date)}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => open({ type: "movement", investmentId: p.investment.id, kind: "buy" })}>Aporte</Button>
                <Button size="sm" variant="secondary" onClick={() => open({ type: "movement", investmentId: p.investment.id, kind: "sell" })}>Resgate</Button>
                <Button size="sm" variant="secondary" onClick={() => open({ type: "movement", investmentId: p.investment.id, kind: "income" })}>Proventos</Button>
                <Button size="sm" variant="secondary" onClick={() => open({ type: "valuation", entity: "investment", id: p.investment.id })}>Atualizar valor</Button>
              </div>
              <div>
                <p className="text-xs font-medium text-fg-3 mb-2">Histórico de aportes, resgates e proventos</p>
                {p.movements.length === 0 ? <p className="text-sm text-fg-3">Sem movimentações.</p> : (
                  <ul className="divide-y divide-border border border-border rounded-lg">
                    {[...p.movements].reverse().map((m) => (
                      <li key={m.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                        <span className="w-20 text-fg-3 num">{formatDate(m.date)}</span>
                        <span className="flex-1">{m.kind === "buy" ? "Aporte" : m.kind === "sell" ? "Resgate" : "Proventos"}{m.quantity ? ` · ${Number(m.quantity).toLocaleString("pt-BR")} un.` : ""}{m.account_id ? ` · ${engine.accountName(m.account_id)}` : ""}</span>
                        <Money value={m.kind === "buy" ? -m.amount : m.amount} signed />
                        <button className="text-fg-3 hover:text-critical" aria-label="Excluir movimentação" onClick={async () => { if (await confirm({ title: "Excluir movimentação?", description: "O lançamento vinculado na conta também será excluído.", danger: true, confirmLabel: "Excluir" })) { try { await api.remove("investment_movements", m.id); toast.success("Movimentação excluída"); } catch (e) { toast.error(errorMessage(e)); } } }}><Trash2 className="size-3.5" /></button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {vals.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-fg-3 mb-2">Histórico de avaliações</p>
                  <ul className="text-sm space-y-1">{[...vals].reverse().map((v) => <li key={v.id} className="flex justify-between"><span className="text-fg-3">{formatDate(v.date)}</span><span className="flex items-center gap-2"><Money value={v.value} /><button className="text-fg-3 hover:text-critical" aria-label="Excluir avaliação" onClick={() => api.remove("valuations", v.id).catch((e) => toast.error(errorMessage(e)))}><Trash2 className="size-3.5" /></button></span></li>)}</ul>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>
    </>
  );
}
