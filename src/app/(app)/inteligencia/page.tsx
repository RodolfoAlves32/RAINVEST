"use client";

import * as React from "react";
import { Sparkles, AlertOctagon, AlertTriangle, Info, CheckCircle2 } from "lucide-react";
import { useFinance } from "@/components/providers";
import { PageHeader, Card, Badge, EmptyState, Tabs, cn } from "@/components/ui";
import { generateInsights, type InsightSeverity } from "@/lib/finance/insights";

const SEV: Record<InsightSeverity, { label: string; icon: React.ComponentType<{ className?: string }>; cls: string; tone: "critical" | "warning" | "info" | "positive" }> = {
  critical: { label: "Crítico", icon: AlertOctagon, cls: "text-critical", tone: "critical" },
  warning: { label: "Atenção", icon: AlertTriangle, cls: "text-warning", tone: "warning" },
  info: { label: "Informativo", icon: Info, cls: "text-info", tone: "info" },
  positive: { label: "Positivo", icon: CheckCircle2, cls: "text-positive", tone: "positive" },
};

export default function InsightsPage() {
  const { engine } = useFinance();
  const insights = React.useMemo(() => generateInsights(engine), [engine]);
  const [filter, setFilter] = React.useState<InsightSeverity | "all">("all");
  const list = filter === "all" ? insights : insights.filter((i) => i.severity === filter);
  return (
    <>
      <PageHeader title="Inteligência financeira" description="Análises automáticas calculadas exclusivamente a partir dos seus dados. Não constituem recomendação de investimento nem garantia de resultado." />
      <Tabs className="mb-4" value={filter} onChange={setFilter} items={[{ value: "all", label: "Todos", count: insights.length }, ...(["critical", "warning", "info", "positive"] as InsightSeverity[]).map((s) => ({ value: s, label: SEV[s].label, count: insights.filter((i) => i.severity === s).length }))]} />
      {list.length === 0 ? <Card><EmptyState icon={Sparkles} title="Sem análises por enquanto" description="Os insights aparecem conforme você registra receitas, despesas, orçamentos e investimentos. Quanto mais histórico, mais precisas as comparações." /></Card> : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((i) => {
            const S = SEV[i.severity];
            return (
              <Card key={i.id} className="p-4 flex gap-3">
                <S.icon className={cn("size-5 shrink-0 mt-0.5", S.cls)} />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1"><p className="font-medium text-sm">{i.title}</p><Badge tone={S.tone}>{S.label}</Badge><Badge>{i.area}</Badge></div>
                  <p className="text-sm text-fg-2 money-value">{i.description}</p>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
