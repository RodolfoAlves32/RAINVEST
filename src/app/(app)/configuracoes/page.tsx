"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Download, LogOut, Moon, Pencil, Plus, Sun, Trash2 } from "lucide-react";
import { useFinance, useTheme } from "@/components/providers";
import { PageHeader, Card, CardHeader, Field, Input, Select, Button, Switch, Badge, Dot, RowMenu, Tabs, useConfirm, cn } from "@/components/ui";
import { useForms } from "@/components/forms/form-host";
import { handleServerError } from "@/components/forms/fields";
import { downloadBackup } from "@/lib/client/export";
import { api, errorMessage, request } from "@/lib/client/api";
import { NOTIFICATION_TYPES, defaultNotificationPrefs } from "@/lib/finance/notifications";
import { changePasswordSchema, deleteAccountSchema } from "@/lib/validation/schemas";
import { formatDate } from "@/lib/dates";

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Configurações" description="Perfil, preferências, notificações, categorias e segurança da conta." />
      <div className="grid gap-4 xl:grid-cols-2">
        <Profile />
        <Preferences />
        <Notifications />
        <Categories />
        <Security />
        <DataPrivacy />
      </div>
    </>
  );
}

function Profile() {
  const { data } = useFinance();
  const [name, setName] = React.useState(data.user.name);
  const [busy, setBusy] = React.useState(false);
  return (
    <Card>
      <CardHeader title="Perfil" description={`Conta criada em ${formatDate(data.user.created_at.slice(0, 10))}`} />
      <form className="px-5 pb-5 space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return toast.error("Informe seu nome");
        setBusy(true);
        try { await api.action("settings", { name: name.trim() }); toast.success("Perfil atualizado"); } catch (err) { toast.error(errorMessage(err)); } finally { setBusy(false); }
      }}>
        <Field label="Nome" htmlFor="name"><Input id="name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="E-mail" hint="O e-mail é usado para login e recuperação de senha."><Input value={data.user.email} disabled /></Field>
        <div className="flex justify-end"><Button type="submit" loading={busy} disabled={name.trim() === data.user.name}>Salvar</Button></div>
      </form>
    </Card>
  );
}

function Preferences() {
  const { data } = useFinance();
  const { theme, setTheme } = useTheme();
  const s = data.user.settings;
  const save = async (patch: Record<string, unknown>) => { try { await api.action("settings", patch); toast.success("Preferência salva"); } catch (e) { toast.error(errorMessage(e)); } };
  return (
    <Card>
      <CardHeader title="Preferências" />
      <div className="px-5 pb-5 space-y-4">
        <Field label="Tema">
          <Tabs value={theme} onChange={(t) => setTheme(t)} items={[{ value: "dark", label: <span className="flex items-center gap-1.5"><Moon className="size-3.5" /> Escuro</span> }, { value: "light", label: <span className="flex items-center gap-1.5"><Sun className="size-3.5" /> Claro</span> }]} />
        </Field>
        <Field label="Moeda de exibição" hint="Os valores são armazenados sem conversão cambial; a moeda altera apenas a formatação.">
          <Select value={s.currency} onChange={(e) => save({ currency: e.target.value })}><option value="BRL">Real (R$)</option><option value="USD">Dólar (US$)</option><option value="EUR">Euro (€)</option></Select>
        </Field>
        <Field label="Meta da reserva de emergência" hint="Usada nos insights e no simulador de reserva.">
          <Select value={String(s.emergencyMonths)} onChange={(e) => save({ emergencyMonths: Number(e.target.value) })}>{[3, 4, 6, 9, 12, 18, 24].map((m) => <option key={m} value={m}>{m} meses de custo essencial</option>)}</Select>
        </Field>
        <p className="text-xs text-fg-3">Idioma pt-BR · datas DD/MM/AAAA · fuso America/Sao_Paulo.</p>
      </div>
    </Card>
  );
}

function Notifications() {
  const { data } = useFinance();
  const [prefs, setPrefs] = React.useState(() => ({ ...defaultNotificationPrefs(), ...(data.user.settings.notifications ?? {}) }));
  const [busy, setBusy] = React.useState(false);
  return (
    <Card id="notificacoes" className="scroll-mt-20">
      <CardHeader title="Notificações" description="Alertas exibidos dentro do app (sino no topo). Defina quais tipos receber e com quantos dias de antecedência." />
      <div className="px-5 pb-5">
        <ul className="divide-y divide-border">
          {(Object.keys(NOTIFICATION_TYPES) as (keyof typeof NOTIFICATION_TYPES)[]).map((k) => {
            const t = NOTIFICATION_TYPES[k];
            const p = prefs[k] ?? { enabled: true, days: t.defaultDays };
            return (
              <li key={k} className="flex items-center justify-between gap-3 py-2.5">
                <Switch checked={p.enabled} onChange={(v) => setPrefs({ ...prefs, [k]: { ...p, enabled: v } })} label={t.label} />
                {t.hasDays && <label className="flex items-center gap-1.5 text-xs text-fg-3 shrink-0">
                  <Input type="number" min={0} max={60} className="h-8 w-16 num text-right" disabled={!p.enabled} value={p.days} onChange={(e) => setPrefs({ ...prefs, [k]: { ...p, days: Math.min(Math.max(Number(e.target.value) || 0, 0), 60) } })} aria-label={`Dias de antecedência: ${t.label}`} /> dias antes
                </label>}
              </li>
            );
          })}
        </ul>
        <div className="flex justify-end mt-3"><Button loading={busy} onClick={async () => { setBusy(true); try { await api.action("settings", { notifications: prefs }); toast.success("Notificações atualizadas"); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); } }}>Salvar notificações</Button></div>
      </div>
    </Card>
  );
}

function Categories() {
  const { data } = useFinance();
  const forms = useForms();
  const confirm = useConfirm();
  const [kind, setKind] = React.useState<"expense" | "income">("expense");
  const [showArchived, setShowArchived] = React.useState(false);
  const usage = React.useMemo(() => {
    const m = new Map<string, number>();
    for (const t of data.transactions) if (t.category_id) m.set(t.category_id, (m.get(t.category_id) ?? 0) + 1);
    for (const p of data.cardPurchases) if (p.category_id) m.set(p.category_id, (m.get(p.category_id) ?? 0) + 1);
    return m;
  }, [data]);
  const list = data.categories.filter((c) => c.kind === kind && (showArchived || !c.archived)).sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name, "pt-BR"));
  return (
    <Card id="categorias" className="scroll-mt-20">
      <CardHeader title="Categorias" description="Categorias em uso são arquivadas em vez de excluídas, preservando o histórico." action={<Button size="sm" onClick={() => forms.open({ type: "category", kind })}><Plus className="size-3.5" /> Nova</Button>} />
      <div className="px-5 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <Tabs value={kind} onChange={setKind} items={[{ value: "expense", label: "Despesas" }, { value: "income", label: "Receitas" }]} />
          <label className="flex items-center gap-2 text-xs text-fg-3"><input type="checkbox" className="accent-[var(--brand)]" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Mostrar arquivadas</label>
        </div>
        <ul className="divide-y divide-border max-h-96 overflow-auto scroll-thin">
          {list.map((c) => (
            <li key={c.id} className={cn("flex items-center justify-between gap-3 py-2 text-sm", c.archived && "opacity-60")}>
              <span className="flex items-center gap-2 min-w-0"><Dot color={c.color} /><span className="truncate">{c.name}</span>{c.archived && <Badge>Arquivada</Badge>}</span>
              <span className="flex items-center gap-2 shrink-0">
                <span className="text-xs text-fg-3 num">{usage.get(c.id) ?? 0} lanç.</span>
                <RowMenu items={[
                  { label: "Editar", icon: Pencil, onSelect: () => forms.open({ type: "category", category: c }) },
                  { label: c.archived ? "Reativar" : "Arquivar", icon: c.archived ? ArchiveRestore : Archive, onSelect: () => api.update("categories", c.id, { ...c, archived: !c.archived }).catch((e) => toast.error(errorMessage(e))) },
                  { label: "Excluir", icon: Trash2, danger: true, onSelect: async () => {
                    const used = usage.get(c.id) ?? 0;
                    if (!(await confirm({ title: "Excluir categoria?", description: used ? `Ela está em ${used} lançamento(s); por isso será arquivada, mantendo o histórico.` : "A categoria será excluída definitivamente.", danger: true, confirmLabel: used ? "Arquivar" : "Excluir" }))) return;
                    try { await api.remove("categories", c.id); } catch (e) { toast.error(errorMessage(e)); }
                  } },
                ]} />
              </span>
            </li>
          ))}
          {!list.length && <li className="py-6 text-center text-sm text-fg-3">Nenhuma categoria.</li>}
        </ul>
      </div>
    </Card>
  );
}

function Security() {
  const f = useForm<z.input<typeof changePasswordSchema>>({ resolver: zodResolver(changePasswordSchema), defaultValues: { current: "", password: "" } });
  const router = useRouter();
  return (
    <Card>
      <CardHeader title="Segurança" description="Senhas são armazenadas com hash scrypt e sal individual. Sessões usam cookie httpOnly." />
      <form className="px-5 pb-5 space-y-4" noValidate onSubmit={f.handleSubmit(async (v) => {
        try { await api.action("change-password", v, false); toast.success("Senha alterada"); f.reset(); } catch (e) { handleServerError(e, f.setError); }
      })}>
        <Field label="Senha atual" htmlFor="current" error={f.formState.errors.current?.message}><Input id="current" type="password" autoComplete="current-password" {...f.register("current")} /></Field>
        <Field label="Nova senha" htmlFor="password" hint="Mínimo de 8 caracteres, com letras e números." error={f.formState.errors.password?.message}><Input id="password" type="password" autoComplete="new-password" {...f.register("password")} /></Field>
        <div className="flex flex-wrap justify-between gap-2">
          <Button variant="secondary" onClick={async () => { await request("POST", "/api/auth/logout").catch(() => {}); router.replace("/entrar"); router.refresh(); }}><LogOut className="size-4" /> Sair</Button>
          <Button type="submit" loading={f.formState.isSubmitting}>Alterar senha</Button>
        </div>
      </form>
    </Card>
  );
}

function DataPrivacy() {
  const f = useForm<z.input<typeof deleteAccountSchema>>({ resolver: zodResolver(deleteAccountSchema), defaultValues: { password: "", confirm: "" as never } });
  const confirm = useConfirm();
  const router = useRouter();
  return (
    <Card>
      <CardHeader title="Seus dados" description="Exporte tudo o que está armazenado na sua conta ou exclua a conta definitivamente." />
      <div className="px-5 pb-5 space-y-5">
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => downloadBackup().catch((e) => toast.error(errorMessage(e)))}><Download className="size-4" /> Exportar meus dados (JSON)</Button>
          <Button variant="ghost" onClick={() => router.push("/importacao")}>Backup e restauração</Button>
        </div>
        <form className="rounded-lg border border-critical/30 bg-critical/5 p-4 space-y-3" noValidate onSubmit={f.handleSubmit(async (v) => {
          if (!(await confirm({ title: "Excluir conta definitivamente?", description: "Todos os dados (contas, lançamentos, cartões, investimentos, anexos) serão apagados. Esta ação não pode ser desfeita.", danger: true, confirmLabel: "Excluir conta" }))) return;
          try { await api.action("delete-account", v, false); toast.success("Conta excluída"); router.replace("/entrar"); router.refresh(); } catch (e) { handleServerError(e, f.setError); }
        })}>
          <p className="text-sm font-medium text-critical">Excluir conta</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Sua senha" htmlFor="del-pass" error={f.formState.errors.password?.message}><Input id="del-pass" type="password" autoComplete="current-password" {...f.register("password")} /></Field>
            <Field label='Digite "EXCLUIR"' htmlFor="del-confirm" error={f.formState.errors.confirm?.message}><Input id="del-confirm" autoComplete="off" {...f.register("confirm")} /></Field>
          </div>
          <div className="flex justify-end"><Button type="submit" variant="danger" loading={f.formState.isSubmitting}><Trash2 className="size-4" /> Excluir minha conta</Button></div>
        </form>
      </div>
    </Card>
  );
}
