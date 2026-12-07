"use client";

import * as React from "react";
import { toast } from "sonner";
import { Plus, Landmark, ArrowLeftRight, Pencil, Trash2, Power } from "lucide-react";
import { useFinance } from "@/components/providers";
import { useForms } from "@/components/forms/form-host";
import { PageHeader, Button, Card, Money, Badge, RowMenu, EmptyState, useConfirm, cn, Tabs } from "@/components/ui";
import { ACCOUNT_TYPE_LABEL } from "@/lib/labels";
import { api, errorMessage } from "@/lib/client/api";
import { formatDate } from "@/lib/dates";
import { transactionEffects } from "@/lib/finance/ledger";
import { TX_KIND_LABEL } from "@/lib/labels";
import type { Account } from "@/lib/types";

export default function AccountsPage() {
  const { data, engine } = useFinance();
  const { open } = useForms();
  const confirm = useConfirm();
  const [view, setView] = React.useState<"active" | "inactive">("active");
  const [selected, setSelected] = React.useState<string | null>(null);
  const list = data.accounts.filter((a) => (view === "active" ? a.active : !a.active));
  const sel = data.accounts.find((a) => a.id === selected) ?? list[0];

  async function remove(a: Account) {
    const used = data.transactions.some((t) => t.account_id === a.id || t.to_account_id === a.id);
    if (!(await confirm({ title: `Excluir ${a.name}?`, description: used ? "Esta conta possui movimentações. Elas serão mantidas, mas ficarão sem conta associada (o saldo delas deixará de ser contabilizado). Prefira desativar a conta." : "A conta será excluída.", confirmLabel: "Excluir", danger: true }))) return;
    try { await api.remove("accounts", a.id); toast.success("Conta excluída"); } catch (e) { toast.error(errorMessage(e)); }
  }
  async function toggle(a: Account) {
    try { await api.update("accounts", a.id, { ...a, active: !a.active }); toast.success(a.active ? "Conta desativada" : "Conta reativada"); } catch (e) { toast.error(errorMessage(e)); }
  }

  const history = sel ? data.transactions
    .flatMap((t) => transactionEffects(t).filter((e) => e.accountId === sel.id).map((e) => ({ t, e })))
    .sort((a, b) => (a.e.date < b.e.date ? 1 : -1)) : [];
  let running = sel ? engine.balances.get(sel.id) ?? 0 : 0;
  const withRunning = history.map((h) => { const r = { ...h, balance: running }; running -= h.e.delta; return r; });

  return (
    <>
      <PageHeader title="Contas bancárias" description="Saldos calculados a partir do saldo inicial e das movimentações realizadas."
        actions={<><Button variant="secondary" onClick={() => open({ type: "transfer" })} disabled={data.accounts.length < 2}><ArrowLeftRight className="size-4" /> Transferir</Button><Button onClick={() => open({ type: "account" })}><Plus className="size-4" /> Nova conta</Button></>} />
      <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
        <Tabs value={view} onChange={setView} items={[{ value: "active", label: "Ativas", count: data.accounts.filter((a) => a.active).length }, { value: "inactive", label: "Inativas", count: data.accounts.filter((a) => !a.active).length }]} />
        <p className="text-sm text-fg-3">Saldo total: <Money value={engine.totalBalance} className="text-fg font-semibold" /></p>
      </div>
      {list.length === 0 ? (
        <Card><EmptyState icon={Landmark} title={view === "active" ? "Nenhuma conta ativa" : "Nenhuma conta inativa"} description="Cadastre contas correntes, poupanças, carteiras e contas de investimento." action={view === "active" && <Button onClick={() => open({ type: "account" })}>Cadastrar conta</Button>} /></Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="grid gap-3 content-start sm:grid-cols-2 lg:grid-cols-1">
            {list.map((a) => {
              const bal = engine.balances.get(a.id) ?? 0;
              return (
                <Card key={a.id} onClick={() => setSelected(a.id)} className={cn("p-4 cursor-pointer transition-colors", sel?.id === a.id ? "border-brand/60 ring-1 ring-brand/30" : "hover:border-border-strong")}>
                  <div className="flex items-start gap-3">
                    <div className="size-10 rounded-xl grid place-items-center shrink-0" style={{ background: `${a.color}22`, color: a.color }}><Landmark className="size-5" /></div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-fg truncate">{a.name}</p>
                      <p className="text-xs text-fg-3 truncate">{a.institution || "—"} · {ACCOUNT_TYPE_LABEL[a.type]}</p>
                    </div>
                    <RowMenu items={[
                      { label: "Editar", icon: Pencil, onSelect: () => open({ type: "account", account: a }) },
                      { label: a.active ? "Desativar" : "Reativar", icon: Power, onSelect: () => toggle(a) },
                      { label: "Excluir", icon: Trash2, danger: true, onSelect: () => remove(a) },
                    ]} />
                  </div>
                  <div className="mt-4 flex items-end justify-between">
                    <div><p className="text-[11px] text-fg-3">Saldo atual</p><Money value={bal} className={cn("text-xl font-semibold", bal < 0 && "text-negative")} /></div>
                    <div className="text-right"><p className="text-[11px] text-fg-3">Saldo inicial</p><Money value={a.initial_balance} className="text-xs text-fg-2" /></div>
                  </div>
                  {!a.include_in_total && <Badge className="mt-2">Fora do saldo total</Badge>}
                </Card>
              );
            })}
          </div>
          {sel && (
            <Card className="min-w-0">
              <div className="px-5 pt-4 pb-3 border-b border-border">
                <h3 className="text-sm font-semibold">Histórico de movimentações · {sel.name}</h3>
                <p className="text-xs text-fg-3">Somente movimentações realizadas afetam o saldo. Pendências aparecem na Central de pendências.</p>
              </div>
              {withRunning.length === 0 ? <EmptyState title="Sem movimentações" description="As movimentações realizadas desta conta aparecerão aqui." /> : (
                <ul className="divide-y divide-border max-h-[640px] overflow-y-auto scroll-thin">
                  {withRunning.map(({ t, e, balance }) => (
                    <li key={t.id + e.delta} className="flex items-center gap-3 px-5 py-2.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-fg truncate">{t.description}</p>
                        <p className="text-xs text-fg-3">{formatDate(e.date)} · {TX_KIND_LABEL[t.kind]}</p>
                      </div>
                      <div className="text-right">
                        <Money value={e.delta} signed className={cn("text-sm font-medium", e.delta > 0 ? "text-positive" : "text-fg")} />
                        <p className="text-[11px] text-fg-3">saldo <Money value={balance} /></p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
      )}
    </>
  );
}
