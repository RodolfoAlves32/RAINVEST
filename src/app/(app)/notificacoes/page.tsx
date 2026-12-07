"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Bell, AlertOctagon, AlertTriangle, Info, CheckCircle2, Check, X, Settings } from "lucide-react";
import { useFinance } from "@/components/providers";
import { PageHeader, Card, Button, Badge, EmptyState, Tabs, cn } from "@/components/ui";
import { buildNotifications } from "@/lib/finance/notifications";
import { api, errorMessage } from "@/lib/client/api";
import { formatDate } from "@/lib/dates";

const ICON = { critical: AlertOctagon, warning: AlertTriangle, info: Info, positive: CheckCircle2 };
const CLS = { critical: "text-critical", warning: "text-warning", info: "text-info", positive: "text-positive" };

export default function NotificationsPage() {
  const { data, engine } = useFinance();
  const [tab, setTab] = React.useState<"new" | "read">("new");
  const states = new Map(data.notificationStates.map((s) => [s.key, s.state]));
  const all = buildNotifications(engine).filter((n) => states.get(n.key) !== "dismissed");
  const list = all.filter((n) => (tab === "new" ? !states.has(n.key) : states.get(n.key) === "read"));
  const mark = async (keys: string[], state: "read" | "dismissed") => { try { await api.action("notifications", { keys, state }); } catch (e) { toast.error(errorMessage(e)); } };
  return (
    <>
      <PageHeader title="Notificações" description="Alertas gerados a partir dos seus dados, conforme as preferências configuradas."
        actions={<><Link href="/configuracoes#notificacoes"><Button variant="secondary"><Settings className="size-4" /> Preferências</Button></Link>{tab === "new" && list.length > 0 && <Button onClick={() => mark(list.map((n) => n.key), "read")}><Check className="size-4" /> Marcar todas como lidas</Button>}</>} />
      <Tabs className="mb-4" value={tab} onChange={setTab} items={[{ value: "new", label: "Novas", count: all.filter((n) => !states.has(n.key)).length }, { value: "read", label: "Lidas", count: all.filter((n) => states.get(n.key) === "read").length }]} />
      <Card>
        {list.length === 0 ? <EmptyState icon={Bell} title={tab === "new" ? "Tudo em dia" : "Nenhuma notificação lida"} description="Você será avisado sobre vencimentos, faturas, orçamentos, metas e saldo." /> : (
          <ul className="divide-y divide-border">
            {list.map((n) => {
              const I = ICON[n.severity];
              return (
                <li key={n.key} className="flex items-start gap-3 px-4 py-3">
                  <I className={cn("size-5 mt-0.5 shrink-0", CLS[n.severity])} />
                  <Link href={n.href} className="flex-1 min-w-0" onClick={() => tab === "new" && mark([n.key], "read")}>
                    <p className="text-sm font-medium">{n.title}</p>
                    <p className="text-sm text-fg-2 money-value">{n.message}</p>
                    <p className="text-xs text-fg-3 mt-0.5">{formatDate(n.date)}</p>
                  </Link>
                  <div className="flex gap-1">
                    {tab === "new" && <button className="p-1.5 rounded-md text-fg-3 hover:text-fg hover:bg-surface-2" aria-label="Marcar como lida" onClick={() => mark([n.key], "read")}><Check className="size-4" /></button>}
                    <button className="p-1.5 rounded-md text-fg-3 hover:text-fg hover:bg-surface-2" aria-label="Dispensar" onClick={() => mark([n.key], "dismissed")}><X className="size-4" /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <p className="text-xs text-fg-3 mt-3"><Badge>Info</Badge> As notificações são exibidas no aplicativo. Envio por e-mail ou push depende de configuração externa (ver README).</p>
    </>
  );
}
