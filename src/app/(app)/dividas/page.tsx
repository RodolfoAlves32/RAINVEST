"use client";

import * as React from "react";
import { toast } from "sonner";
import { Plus, FileMinus, Pencil, Trash2, FastForward, CheckCircle2 } from "lucide-react";
import { useFinance } from "@/components/providers";
import { useForms } from "@/components/forms/form-host";
import { PageHeader, Card, Button, Money, Badge, Progress, Stat, EmptyState, RowMenu, Modal, Select, Field, Switch, useConfirm, cn } from "@/components/ui";
import { ChartCard, TrendChart, C } from "@/components/charts";
import { SYSTEM_LABEL, presentValue, type DebtStatus } from "@/lib/finance/debts";
import { DEBT_TYPE_LABEL } from "@/lib/labels";
import { formatDate, monthLabel, monthKey } from "@/lib/dates";
import { formatMoney, formatPercent } from "@/lib/money";
import { monthlyToAnnual } from "@/lib/finance/simulators";
import { api, errorMessage } from "@/lib/client/api";

export default function DebtsPage() {
  const { data, engine } = useFinance();
  const { open } = useForms();
  const confirm = useConfirm();
  const [sel, setSel] = React.useState<string | null>(null);
  const [anticipate, setAnticipate] = React.useState<DebtStatus | null>(null);
  const debts = engine.debts;
  const active = debts.filter((d) => d.debt.status === "active");
  const current = debts.find((d) => d.debt.id === sel) ?? active[0] ?? debts[0];
  const monthly = active.reduce((s, d) => s + (d.installments.filter((t) => t.status !== "paid" && t.status !== "cancelled" && monthKey(t.due_date ?? t.date) === engine.currentMonth).reduce((a, t) => a + t.amount, 0)), 0);

  // projeção do saldo devedor total (todas as dívidas ativas)
  const keys = [...new Set(active.flatMap((d) => d.installments.filter((t) => t.status !== "paid" && t.status !== "cancelled").map((t) => monthKey(t.due_date ?? t.date))))].sort();
  const balanceSeries = keys.map((k) => ({ m: monthLabel(k, true), saldo: active.reduce((s, d) => s + d.installments.filter((t) => t.status !== "paid" && t.status !== "cancelled" && monthKey(t.due_date ?? t.date) > k).reduce((a, t) => a + (t.principal ?? t.amount), 0), 0) }));

  async function remove(d: DebtStatus) {
    if (!(await confirm({ title: `Excluir ${d.debt.name}?`, description: "A dívida e todas as suas parcelas (inclusive as pagas) serão excluídas, e os saldos das contas recalculados. Para manter o histórico, altere o status para Quitada ou Cancelada.", confirmLabel: "Excluir", danger: true }))) return;
    try { await api.remove("debts", d.debt.id); setSel(null); toast.success("Dívida excluída"); } catch (e) { toast.error(errorMessage(e)); }
  }

  return (
    <>
      <PageHeader title="Dívidas e financiamentos" description="Cronogramas pelo sistema Price, SAC ou parcelas sem juros. Parcelas aparecem na Central de pendências."
        actions={<Button onClick={() => open({ type: "debt" })}><Plus className="size-4" /> Nova dívida</Button>} />
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4 mb-4">
        <Stat label="Saldo devedor" value={<Money value={engine.debtsOutstanding} />} sub={`${active.length} dívida(s) ativa(s)`} />
        <Stat label="Faturas de cartão em aberto" value={<Money value={engine.cardsUsed} />} sub="Inclui parcelas futuras" />
        <Stat label="Parcelas no mês" value={<Money value={monthly} />} />
        <Stat label="Quitação hoje (valor presente)" value={<Money value={active.reduce((s, d) => s + d.payoffToday, 0)} />} sub="Desconto à taxa do contrato" />
      </div>
      {debts.length === 0 ? <Card><EmptyState icon={FileMinus} title="Nenhuma dívida cadastrada" description="Cadastre empréstimos, financiamentos, dívidas pessoais e outras obrigações para acompanhar saldo devedor e previsão de quitação." action={<Button onClick={() => open({ type: "debt" })}>Cadastrar dívida</Button>} /></Card> : (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 mb-4">
            {debts.map((d) => {
              const pct = d.installments.length ? (d.paidCount / d.installments.length) * 100 : 0;
              return (
                <Card key={d.debt.id} onClick={() => setSel(d.debt.id)} className={cn("p-4 cursor-pointer", current?.debt.id === d.debt.id ? "border-brand/60 ring-1 ring-brand/30" : "hover:border-border-strong")}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><p className="font-medium truncate">{d.debt.name}</p><p className="text-xs text-fg-3">{DEBT_TYPE_LABEL[d.debt.type]}{d.debt.creditor ? ` · ${d.debt.creditor}` : ""}</p></div>
                    <div className="flex items-center gap-1">
                      <Badge tone={d.debt.status === "active" ? "warning" : d.debt.status === "settled" ? "positive" : "neutral"}>{d.debt.status === "active" ? "Ativa" : d.debt.status === "settled" ? "Quitada" : "Cancelada"}</Badge>
                      <RowMenu items={[
                        { label: "Antecipar / quitar", icon: FastForward, onSelect: () => setAnticipate(d), hidden: d.debt.status !== "active" },
                        { label: "Editar", icon: Pencil, onSelect: () => open({ type: "debt", debt: d.debt }) },
                        { label: "Excluir", icon: Trash2, danger: true, onSelect: () => remove(d) },
                      ]} />
                    </div>
                  </div>
                  <div className="mt-3 flex justify-between items-end">
                    <div><p className="text-[11px] text-fg-3">Saldo devedor</p><Money value={d.outstanding} className="text-lg font-semibold" /></div>
                    <div className="text-right text-xs text-fg-3">{d.paidCount}/{d.installments.length} pagas</div>
                  </div>
                  <Progress value={pct} className="mt-2" label="Parcelas pagas" />
                  <p className="text-xs text-fg-3 mt-2">{d.nextDue ? <>Próxima: {formatDate(d.nextDue.due_date)} · <Money value={d.nextDue.amount} /></> : "Sem parcelas em aberto"}</p>
                </Card>
              );
            })}
          </div>
          {current && (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
              <Card className="p-5 space-y-3 text-sm h-fit">
                <h3 className="font-semibold">{current.debt.name}</h3>
                {[
                  ["Valor original", <Money key="a" value={current.debt.original_amount} />],
                  ["Saldo devedor", <Money key="b" value={current.outstanding} />],
                  ["Taxa de juros", current.debt.interest_rate ? `${formatPercent(current.debt.interest_rate, 2)} a.m. (${formatPercent(monthlyToAnnual(current.debt.interest_rate), 2)} a.a.)` : "Sem juros"],
                  ["Método de cálculo", SYSTEM_LABEL[current.debt.system]],
                  ["Parcelas", `${current.installments.length} (${current.paidCount} pagas, ${current.remainingCount} restantes)`],
                  ["Custo total", <Money key="c" value={current.totalCost} />],
                  ["Juros totais", <Money key="d" value={current.totalInterest} />],
                  ["Total já pago", <Money key="e" value={current.paidAmount} />],
                  ["Próximo vencimento", current.nextDue ? formatDate(current.nextDue.due_date) : "—"],
                  ["Previsão de quitação", current.payoffDate ? formatDate(current.payoffDate) : "Quitada"],
                  ["Quitação antecipada hoje", <Money key="f" value={current.payoffToday} />],
                ].map(([k, v]) => <div key={String(k)} className="flex justify-between gap-3 border-b border-border/60 pb-2"><span className="text-fg-3">{k}</span><span className="text-right font-medium">{v}</span></div>)}
                {current.debt.status === "active" && <Button className="w-full" variant="secondary" onClick={() => setAnticipate(current)}><FastForward className="size-4" /> Simular e antecipar parcelas</Button>}
              </Card>
              <Card className="min-w-0">
                <div className="px-5 pt-4 pb-2"><h3 className="text-sm font-semibold">Cronograma</h3></div>
                <div className="overflow-x-auto max-h-[520px] overflow-y-auto scroll-thin">
                  <table className="w-full text-sm min-w-[560px]">
                    <thead className="sticky top-0 bg-surface"><tr className="text-xs text-fg-3 border-b border-border">{["#", "Vencimento", "Parcela", "Amortização", "Juros", "Status", ""].map((h, i) => <th key={i} className={cn("font-medium py-2 px-3", i >= 2 && i <= 4 ? "text-right" : "text-left")}>{h}</th>)}</tr></thead>
                    <tbody>
                      {current.installments.map((t) => (
                        <tr key={t.id} className="border-b border-border/60">
                          <td className="py-2 px-3 text-fg-3 num">{t.installment_number}</td>
                          <td className="py-2 px-3 num">{formatDate(t.due_date)}</td>
                          <td className="py-2 px-3 text-right"><Money value={t.amount} /></td>
                          <td className="py-2 px-3 text-right"><Money value={t.principal ?? 0} /></td>
                          <td className="py-2 px-3 text-right"><Money value={t.interest ?? 0} /></td>
                          <td className="py-2 px-3"><Badge tone={t.status === "paid" ? "positive" : (t.due_date ?? "") < engine.today && t.status !== "cancelled" ? "critical" : t.status === "partial" ? "info" : "neutral"}>{t.status === "paid" ? "Paga" : t.status === "cancelled" ? "Cancelada" : t.status === "partial" ? "Parcial" : (t.due_date ?? "") < engine.today ? "Vencida" : "Pendente"}</Badge></td>
                          <td className="py-2 px-3">{t.status !== "paid" && t.status !== "cancelled" && <button className="text-xs text-brand flex items-center gap-1" onClick={() => open({ type: "pay", tx: t })}><CheckCircle2 className="size-3.5" />Pagar</button>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}
          {balanceSeries.length > 1 && (
            <div className="mt-4">
              <ChartCard title="Projeção do saldo devedor" description="Principal em aberto após cada mês, considerando o cronograma" table={{ columns: ["Mês", "Saldo devedor"], rows: balanceSeries.map((b) => [b.m, formatMoney(b.saldo)]) }}>
                <TrendChart data={balanceSeries} xKey="m" series={[{ key: "saldo", label: "Saldo devedor", color: C.expense }]} />
              </ChartCard>
            </div>
          )}
        </>
      )}
      {anticipate && <DebtAnticipateModal status={anticipate} onClose={() => setAnticipate(null)} />}
    </>
  );
}

function DebtAnticipateModal({ status, onClose }: { status: DebtStatus; onClose: () => void }) {
  const { data, engine } = useFinance();
  const openInst = status.installments.filter((t) => t.status !== "paid" && t.status !== "cancelled");
  const [sel, setSel] = React.useState<string[]>([]);
  const [account, setAccount] = React.useState(status.debt.account_id ?? data.accounts.find((a) => a.active)?.id ?? "");
  const [discount, setDiscount] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const rate = status.debt.interest_rate;
  const rows = openInst.filter((t) => sel.includes(t.id)).map((t) => { const open = t.amount - (t.status === "partial" ? t.paid_amount : 0); return { open, pv: discount ? presentValue(open, rate, engine.today, t.due_date ?? t.date) : open }; });
  const nominal = rows.reduce((s, r) => s + r.open, 0);
  const pay = rows.reduce((s, r) => s + r.pv, 0);
  const selectLast = (n: number) => setSel(openInst.slice(-n).map((t) => t.id));
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`Antecipar parcelas · ${status.debt.name}`} size="lg"
      description="Desconto calculado pelo valor presente de cada parcela à taxa do contrato: VP = parcela ÷ (1 + i)^(dias/30)."
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={busy} disabled={!sel.length || !account} onClick={async () => {
        setBusy(true);
        try { await api.action("debt-anticipate", { debt_id: status.debt.id, installment_ids: sel, account_id: account, paid_date: engine.today, use_discount: discount }); toast.success("Parcelas antecipadas"); onClose(); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
      }}>Pagar {sel.length ? formatMoney(pay) : ""}</Button></>}>
      <div className="flex flex-wrap gap-2 mb-3">
        <Button size="sm" variant="secondary" onClick={() => selectLast(1)}>Última parcela</Button>
        <Button size="sm" variant="secondary" onClick={() => selectLast(Math.min(6, openInst.length))}>Últimas 6</Button>
        <Button size="sm" variant="secondary" onClick={() => setSel(openInst.map((t) => t.id))}>Quitar tudo</Button>
        <Button size="sm" variant="ghost" onClick={() => setSel([])}>Limpar</Button>
      </div>
      <ul className="divide-y divide-border border border-border rounded-lg max-h-64 overflow-y-auto scroll-thin mb-4">
        {openInst.map((t) => (
          <li key={t.id}><label className="flex items-center gap-3 px-3 py-2 cursor-pointer text-sm">
            <input type="checkbox" className="accent-[var(--brand)]" checked={sel.includes(t.id)} onChange={(e) => setSel((s) => (e.target.checked ? [...s, t.id] : s.filter((x) => x !== t.id)))} />
            <span className="flex-1">Parcela {t.installment_number} · {formatDate(t.due_date)}</span>
            <Money value={t.amount} /><span className="text-fg-3 text-xs w-24 text-right">VP <Money value={presentValue(t.amount, rate, engine.today, t.due_date ?? t.date)} /></span>
          </label></li>
        ))}
      </ul>
      <div className="grid sm:grid-cols-2 gap-4 items-end">
        <Field label="Conta de pagamento">
          <Select value={account} onChange={(e) => setAccount(e.target.value)}>{data.accounts.filter((a) => a.active).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select>
        </Field>
        <Switch checked={discount} onChange={setDiscount} label="Aplicar desconto de juros" description="Desative se o credor não conceder desconto" />
      </div>
      {sel.length > 0 && (
        <div className="mt-4 grid grid-cols-3 gap-3 rounded-lg bg-surface-2 p-3 text-sm">
          <div><p className="text-xs text-fg-3">Valor nominal</p><Money value={nominal} /></div>
          <div><p className="text-xs text-fg-3">Economia de juros</p><Money value={nominal - pay} className="text-positive" /></div>
          <div><p className="text-xs text-fg-3">Valor a pagar</p><Money value={pay} className="font-semibold" /></div>
        </div>
      )}
    </Modal>
  );
}
