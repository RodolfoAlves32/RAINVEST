"use client";

import * as React from "react";
import { toast } from "sonner";
import { Plus, Building2, Car, Wrench, Package, Pencil, Trash2, RefreshCw } from "lucide-react";
import { useFinance } from "@/components/providers";
import { useForms } from "@/components/forms/form-host";
import { PageHeader, Card, CardHeader, Button, Money, Stat, EmptyState, RowMenu, Badge, useConfirm, cn } from "@/components/ui";
import { ChartCard, TrendChart, BarsChart, C } from "@/components/charts";
import { ASSET_TYPE_LABEL } from "@/lib/labels";
import { formatDate, monthLabel } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { api, errorMessage } from "@/lib/client/api";
import type { AssetType } from "@/lib/types";

const ICON: Record<AssetType, React.ComponentType<{ className?: string }>> = { real_estate: Building2, vehicle: Car, equipment: Wrench, other: Package };

export default function NetWorthPage() {
  const { data, engine } = useFinance();
  const { open } = useForms();
  const confirm = useConfirm();
  const hist = engine.netWorthHistory(12).map((h) => ({ m: monthLabel(h.month, true), ativos: h.assets, passivos: h.liabilities, liquido: h.net, est: h.estimated }));
  const composition = [
    { label: "Contas bancárias e carteiras", value: engine.totalBalance },
    { label: "Investimentos", value: engine.totalInvested },
    { label: "Bens (imóveis, veículos, equipamentos)", value: engine.assetsValue },
  ];
  const liab = [{ label: "Dívidas e financiamentos (saldo devedor)", value: engine.debtsOutstanding }, { label: "Cartões de crédito (faturas e parcelas)", value: engine.cardsUsed }];

  return (
    <>
      <PageHeader title="Patrimônio" description="Ativos − passivos, sem duplicidade: metas não somam; aportes saem das contas e entram nos investimentos."
        actions={<Button onClick={() => open({ type: "asset" })}><Plus className="size-4" /> Novo bem</Button>} />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-4">
        <Stat label="Patrimônio bruto" value={<Money value={engine.grossAssets} />} sub="Total de ativos" />
        <Stat label="Total de passivos" value={<Money value={engine.liabilities} />} />
        <Stat label="Patrimônio líquido" value={<Money value={engine.netWorth} tone="auto" />} />
        <Stat label="Bens cadastrados" value={<Money value={engine.assetsValue} />} sub={`${data.assets.filter((a) => a.active).length} item(ns)`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2 mb-4">
        <Card>
          <CardHeader title="Composição" />
          <div className="px-5 pb-5 space-y-2 text-sm">
            <p className="text-xs font-medium text-fg-3 uppercase tracking-wide">Ativos</p>
            {composition.map((c) => <div key={c.label} className="flex justify-between border-b border-border/60 pb-2"><span className="text-fg-2">{c.label}</span><Money value={c.value} /></div>)}
            <div className="flex justify-between font-medium pb-3"><span>Total de ativos</span><Money value={engine.grossAssets} /></div>
            <p className="text-xs font-medium text-fg-3 uppercase tracking-wide">Passivos</p>
            {liab.map((c) => <div key={c.label} className="flex justify-between border-b border-border/60 pb-2"><span className="text-fg-2">{c.label}</span><Money value={-c.value} /></div>)}
            <div className="flex justify-between font-semibold pt-1 text-base"><span>Patrimônio líquido</span><Money value={engine.netWorth} tone="auto" /></div>
          </div>
        </Card>
        <ChartCard title="Evolução patrimonial" description="Snapshot mensal salvo automaticamente; meses anteriores ao uso do app são estimados"
          table={{ columns: ["Mês", "Ativos", "Passivos", "Líquido"], rows: hist.map((h) => [h.m + (h.est ? "*" : ""), formatMoney(h.ativos), formatMoney(h.passivos), formatMoney(h.liquido)]) }}>
          <TrendChart data={hist} xKey="m" area={false} series={[{ key: "ativos", label: "Ativos", color: C.income }, { key: "passivos", label: "Passivos", color: C.expense }, { key: "liquido", label: "Líquido", color: C.third }]} />
        </ChartCard>
      </div>
      <Card>
        <CardHeader title="Bens e ativos não financeiros" description="Atualize os valores periodicamente; o histórico alimenta a evolução patrimonial." />
        {data.assets.length === 0 ? <EmptyState icon={Building2} title="Nenhum bem cadastrado" description="Imóveis, veículos, equipamentos e outros bens." action={<Button onClick={() => open({ type: "asset" })}>Cadastrar bem</Button>} /> : (
          <ul className="divide-y divide-border">
            {data.assets.map((a) => {
              const I = ICON[a.type];
              const diff = a.current_value - a.purchase_value;
              return (
                <li key={a.id} className={cn("flex items-center gap-3 px-5 py-3", !a.active && "opacity-60")}>
                  <div className="size-9 rounded-lg grid place-items-center bg-surface-2 border border-border"><I className="size-4 text-fg-2" /></div>
                  <div className="flex-1 min-w-0"><p className="text-sm font-medium truncate">{a.name}</p><p className="text-xs text-fg-3">{ASSET_TYPE_LABEL[a.type]}{a.acquisition_date ? ` · adquirido em ${formatDate(a.acquisition_date)}` : ""}</p></div>
                  {!a.active && <Badge>Vendido / inativo</Badge>}
                  <div className="text-right"><Money value={a.current_value} className="text-sm font-medium" />{a.purchase_value > 0 && <p className={cn("text-[11px]", diff >= 0 ? "text-positive" : "text-negative")}>{diff >= 0 ? "+" : ""}{formatMoney(diff)} vs. compra</p>}</div>
                  <RowMenu items={[
                    { label: "Atualizar valor", icon: RefreshCw, onSelect: () => open({ type: "valuation", entity: "asset", id: a.id }) },
                    { label: "Editar", icon: Pencil, onSelect: () => open({ type: "asset", asset: a }) },
                    { label: "Excluir", icon: Trash2, danger: true, onSelect: async () => { if (await confirm({ title: `Excluir ${a.name}?`, danger: true, confirmLabel: "Excluir" })) { try { await api.remove("assets", a.id); toast.success("Bem excluído"); } catch (e) { toast.error(errorMessage(e)); } } } },
                  ]} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <div className="mt-4">
        <ChartCard title="Ativos × passivos por mês" table={{ columns: ["Mês", "Ativos", "Passivos"], rows: hist.map((h) => [h.m, formatMoney(h.ativos), formatMoney(h.passivos)]) }}>
          <BarsChart data={hist} xKey="m" series={[{ key: "ativos", label: "Ativos", color: C.income }, { key: "passivos", label: "Passivos", color: C.expense }]} height={220} />
        </ChartCard>
      </div>
    </>
  );
}
