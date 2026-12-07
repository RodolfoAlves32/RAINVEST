"use client";

import * as React from "react";
import { toast } from "sonner";
import { Plus, Target, Pencil, Trash2, PiggyBank, Trophy } from "lucide-react";
import { useFinance } from "@/components/providers";
import { useForms } from "@/components/forms/form-host";
import { PageHeader, Card, Button, Money, Badge, Progress, Stat, EmptyState, RowMenu, Tabs, Modal, useConfirm, cn } from "@/components/ui";
import { GOAL_TYPE_LABEL } from "@/lib/labels";
import { formatDate } from "@/lib/dates";
import { formatPercent } from "@/lib/money";
import { api, errorMessage } from "@/lib/client/api";
import type { GoalProgress } from "@/lib/finance/engine";

export default function GoalsPage() {
  const { data, engine } = useFinance();
  const { open } = useForms();
  const confirm = useConfirm();
  const [tab, setTab] = React.useState<"active" | "completed" | "archived">("active");
  const [hist, setHist] = React.useState<GoalProgress | null>(null);
  const all = engine.goalProgress();
  const list = all.filter((g) => g.goal.status === tab);
  const act = all.filter((g) => g.goal.status === "active");

  return (
    <>
      <PageHeader title="Metas financeiras" description="Objetivos com prazo, aporte mensal necessário e previsão de conclusão pelo ritmo atual."
        actions={<Button onClick={() => open({ type: "goal" })}><Plus className="size-4" /> Nova meta</Button>} />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-4">
        <Stat label="Metas ativas" value={<span className="num">{act.length}</span>} />
        <Stat label="Acumulado" value={<Money value={act.reduce((s, g) => s + g.accumulated, 0)} />} />
        <Stat label="Falta acumular" value={<Money value={act.reduce((s, g) => s + g.remaining, 0)} />} />
        <Stat label="Aporte mensal necessário" value={<Money value={act.reduce((s, g) => s + (g.monthlyNeeded ?? 0), 0)} />} sub="Soma das metas com prazo" />
      </div>
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: "active", label: "Ativas", count: act.length }, { value: "completed", label: "Concluídas", count: all.filter((g) => g.goal.status === "completed").length }, { value: "archived", label: "Arquivadas", count: all.filter((g) => g.goal.status === "archived").length }]} />
      {list.length === 0 ? <Card><EmptyState icon={Target} title="Nenhuma meta aqui" description="Reserva de emergência, veículo, imóvel, viagem, aposentadoria, independência financeira..." action={tab === "active" && <Button onClick={() => open({ type: "goal" })}>Criar meta</Button>} /></Card> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((g) => {
            const late = g.goal.deadline && g.forecastDate && g.forecastDate > g.goal.deadline && !g.reached;
            const contribs = data.goalContributions.filter((c) => c.goal_id === g.goal.id);
            return (
              <Card key={g.goal.id} className="p-5 flex flex-col gap-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="size-10 rounded-xl grid place-items-center shrink-0" style={{ background: `${g.goal.color}22`, color: g.goal.color }}>{g.reached ? <Trophy className="size-5" /> : <Target className="size-5" />}</div>
                    <div className="min-w-0"><p className="font-medium truncate">{g.goal.name}</p><p className="text-xs text-fg-3">{GOAL_TYPE_LABEL[g.goal.type] ?? g.goal.type}{g.goal.linked_type !== "manual" ? ` · vinculada a ${g.goal.linked_type === "account" ? "conta" : "investimento"}` : ""}</p></div>
                  </div>
                  <RowMenu items={[
                    { label: "Registrar aporte", icon: PiggyBank, onSelect: () => open({ type: "contribution", goalId: g.goal.id }), hidden: g.goal.linked_type !== "manual" },
                    { label: "Histórico de aportes", icon: Target, onSelect: () => setHist(g), hidden: g.goal.linked_type !== "manual" },
                    { label: "Editar", icon: Pencil, onSelect: () => open({ type: "goal", goal: g.goal }) },
                    { label: "Excluir", icon: Trash2, danger: true, onSelect: async () => { if (await confirm({ title: "Excluir meta?", description: "A meta e o histórico de aportes serão excluídos. Nenhum saldo de conta é alterado.", danger: true, confirmLabel: "Excluir" })) { try { await api.remove("goals", g.goal.id); } catch (e) { toast.error(errorMessage(e)); } } } },
                  ]} />
                </div>
                <div>
                  <div className="flex items-end justify-between mb-2"><Money value={g.accumulated} className="text-xl font-semibold" /><span className="text-sm text-fg-3">de <Money value={g.goal.target_amount} /></span></div>
                  <Progress value={g.pct} tone={late ? "warning" : "brand"} label={`Progresso ${g.goal.name}`} />
                  <div className="flex justify-between text-xs mt-1.5"><span className="font-medium">{formatPercent(g.pct, 0)} concluído</span>{g.reached ? <Badge tone="positive">Meta alcançada</Badge> : late ? <Badge tone="warning">Abaixo do ritmo</Badge> : g.goal.deadline ? <Badge tone="brand">No ritmo</Badge> : null}</div>
                </div>
                <dl className="grid grid-cols-2 gap-3 text-sm border-t border-border pt-3">
                  <div><dt className="text-xs text-fg-3">Prazo</dt><dd>{g.goal.deadline ? formatDate(g.goal.deadline) : "Sem prazo"}</dd></div>
                  <div><dt className="text-xs text-fg-3">Aporte mensal necessário</dt><dd>{g.monthlyNeeded !== null ? <Money value={g.monthlyNeeded} /> : "—"}</dd></div>
                  <div><dt className="text-xs text-fg-3">Média de aportes</dt><dd><Money value={g.avgMonthly} />/mês</dd></div>
                  <div><dt className="text-xs text-fg-3">Previsão de conclusão</dt><dd className={cn(late && "text-warning")}>{g.reached ? "Concluída" : g.forecastDate ? formatDate(g.forecastDate) : "Sem aportes"}</dd></div>
                </dl>
                {g.goal.linked_type === "manual" && !g.reached && <Button variant="secondary" size="sm" onClick={() => open({ type: "contribution", goalId: g.goal.id })}><PiggyBank className="size-4" /> Registrar aporte</Button>}
                {contribs.length === 0 && g.goal.linked_type === "manual" && <p className="text-xs text-fg-3 -mt-2">Nenhum aporte registrado.</p>}
              </Card>
            );
          })}
        </div>
      )}
      <p className="text-xs text-fg-3 mt-4">Metas não entram no patrimônio: são destinações de recursos que já estão em contas ou investimentos, evitando contar o mesmo dinheiro duas vezes.</p>
      <Modal open={!!hist} onOpenChange={(o) => !o && setHist(null)} title={`Aportes · ${hist?.goal.name ?? ""}`} size="sm">
        {hist && <ul className="divide-y divide-border">{data.goalContributions.filter((c) => c.goal_id === hist.goal.id).map((c) => (
          <li key={c.id} className="flex items-center justify-between py-2 text-sm"><span className="text-fg-3">{formatDate(c.date)}{c.notes ? ` · ${c.notes}` : ""}</span><span className="flex items-center gap-2"><Money value={c.amount} signed tone="auto" /><button className="text-fg-3 hover:text-critical" aria-label="Excluir aporte" onClick={() => api.remove("goal_contributions", c.id).catch((e) => toast.error(errorMessage(e)))}><Trash2 className="size-3.5" /></button></span></li>
        ))}</ul>}
      </Modal>
    </>
  );
}
