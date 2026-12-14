"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as DropdownPrimitive from "@radix-ui/react-dropdown-menu";
import { Eye, EyeOff, Moon, Sun, Bell, Plus, Menu, X, PanelLeftClose, PanelLeftOpen, LogOut, TrendingUp, TrendingDown, ArrowLeftRight, CreditCard, LineChart, Repeat } from "lucide-react";
import { NAV } from "./nav";
import { Logo, LogoMark } from "./logo";
import { cn, Button, Skeleton, ErrorState } from "@/components/ui";
import { usePrivacy, useTheme, useFinanceState, FinanceProvider } from "@/components/providers";
import { FormHost, useForms } from "@/components/forms/form-host";
import { request } from "@/lib/client/api";
import { createEngine } from "@/lib/finance/engine";
import { buildNotifications } from "@/lib/finance/notifications";

export function AppShell({ userName, children }: { userName: string; children: React.ReactNode }) {
  return (
    <FinanceProvider>
      <FormHost>
        <Shell userName={userName}>{children}</Shell>
      </FormHost>
    </FinanceProvider>
  );
}

function Shell({ userName, children }: { userName: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  React.useEffect(() => { try { setCollapsed(localStorage.getItem("ra-sidebar") === "1"); } catch {} }, []);
  React.useEffect(() => setMobileOpen(false), [pathname]);
  const toggleCollapsed = () => setCollapsed((c) => { try { localStorage.setItem("ra-sidebar", c ? "0" : "1"); } catch {} return !c; });

  return (
    <div className="min-h-dvh flex">
      {/* lateral (desktop) */}
      <aside className={cn("hidden lg:flex flex-col shrink-0 border-r border-border bg-surface sticky top-0 h-dvh transition-[width] duration-200", collapsed ? "w-[68px]" : "w-64")}>
        <div className={cn("h-16 flex items-center border-b border-border", collapsed ? "justify-center" : "px-5")}>
          {collapsed ? <LogoMark /> : <Logo />}
        </div>
        <NavList collapsed={collapsed} pathname={pathname} />
        <div className="border-t border-border p-2">
          <button onClick={toggleCollapsed} className="w-full flex items-center gap-3 rounded-lg px-3 h-9 text-sm text-fg-3 hover:text-fg hover:bg-surface-2" aria-label={collapsed ? "Expandir menu" : "Recolher menu"}>
            {collapsed ? <PanelLeftOpen className="size-4 mx-auto" /> : <><PanelLeftClose className="size-4" /> Recolher menu</>}
          </button>
        </div>
      </aside>

      {/* gaveta (mobile/tablet) */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-black/60 overlay-in" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-surface border-r border-border flex flex-col page-enter pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
            <div className="h-16 flex items-center justify-between px-5 border-b border-border">
              <Logo />
              <button onClick={() => setMobileOpen(false)} className="p-1.5 text-fg-3" aria-label="Fechar menu"><X className="size-5" /></button>
            </div>
            <NavList collapsed={false} pathname={pathname} />
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar userName={userName} onMenu={() => setMobileOpen(true)} />
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-28 lg:pb-10 max-w-[1440px] w-full mx-auto">
          <FinanceGate key={pathname}>{children}</FinanceGate>
        </main>
      </div>
      <MobileFab />
    </div>
  );
}

function NavList({ collapsed, pathname }: { collapsed: boolean; pathname: string }) {
  return (
    <nav className="flex-1 overflow-y-auto scroll-thin py-3 px-2 space-y-4" aria-label="Navegação principal">
      {NAV.map((g, i) => (
        <div key={i}>
          {g.label && !collapsed && <p className="px-3 mb-1 text-[11px] font-medium uppercase tracking-wider text-fg-3">{g.label}</p>}
          {g.label && collapsed && <div className="mx-3 mb-2 border-t border-border" />}
          <ul className="space-y-0.5">
            {g.items.map((it) => {
              const active = it.href === "/" ? pathname === "/" : pathname.startsWith(it.href);
              return (
                <li key={it.href}>
                  <Link href={it.href} title={collapsed ? it.label : undefined} aria-current={active ? "page" : undefined}
                    className={cn("relative flex items-center gap-3 rounded-lg h-9 text-[13.5px] transition-colors", collapsed ? "justify-center" : "px-3",
                      active ? "bg-brand-soft text-fg font-medium" : "text-fg-2 hover:text-fg hover:bg-surface-2")}>
                    {active && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-brand" />}
                    <it.icon className={cn("size-[17px] shrink-0", active ? "text-brand" : "")} />
                    {!collapsed && <span className="truncate">{it.label}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function QuickActions({ trigger, align = "end" }: { trigger: React.ReactNode; align?: "end" | "center" }) {
  const { open } = useForms();
  const { engine } = useFinanceState();
  const items = [
    { label: "Despesa", icon: TrendingDown, run: () => open({ type: "transaction", kind: "expense" }) },
    { label: "Receita", icon: TrendingUp, run: () => open({ type: "transaction", kind: "income" }) },
    { label: "Transferência", icon: ArrowLeftRight, run: () => open({ type: "transfer" }) },
    { label: "Compra no cartão", icon: CreditCard, run: () => open({ type: "cardPurchase" }), disabled: !engine?.data.cards.length },
    { label: "Assinatura / recorrência", icon: Repeat, run: () => open({ type: "recurrence" }) },
    { label: "Investimento", icon: LineChart, run: () => open({ type: "investment" }) },
  ];
  return (
    <DropdownPrimitive.Root>
      <DropdownPrimitive.Trigger asChild>{trigger}</DropdownPrimitive.Trigger>
      <DropdownPrimitive.Portal>
        <DropdownPrimitive.Content align={align} sideOffset={8} className="z-50 w-60 rounded-xl border border-border bg-surface p-1.5 shadow-2xl overlay-in">
          <p className="px-2.5 pt-1 pb-2 text-[11px] uppercase tracking-wider text-fg-3">Novo lançamento</p>
          {items.map((i) => (
            <DropdownPrimitive.Item key={i.label} disabled={i.disabled} onSelect={i.run}
              className="flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm text-fg cursor-pointer outline-none data-[highlighted]:bg-surface-2 data-[disabled]:opacity-40">
              <i.icon className="size-4 text-fg-3" /> {i.label}
            </DropdownPrimitive.Item>
          ))}
        </DropdownPrimitive.Content>
      </DropdownPrimitive.Portal>
    </DropdownPrimitive.Root>
  );
}

function TopBar({ userName, onMenu }: { userName: string; onMenu: () => void }) {
  const { hidden, toggle } = usePrivacy();
  const { theme, setTheme } = useTheme();
  const { engine, data } = useFinanceState();
  const router = useRouter();
  const unread = React.useMemo(() => {
    if (!engine || !data) return 0;
    const states = new Map(data.notificationStates.map((s) => [s.key, s.state]));
    return buildNotifications(engine).filter((n) => !states.has(n.key)).length;
  }, [engine, data]);
  return (
    <header className="sticky top-0 z-30 h-16 box-content pt-[env(safe-area-inset-top)] border-b border-border bg-bg/85 backdrop-blur-md">
      <div className="h-full px-4 sm:px-6 lg:px-8 flex items-center gap-2 max-w-[1440px] mx-auto">
        <button onClick={onMenu} className="lg:hidden p-2 -ml-2 text-fg-2" aria-label="Abrir menu"><Menu className="size-5" /></button>
        <div className="lg:hidden"><LogoMark className="size-7" /></div>
        <div className="flex-1" />
        <button onClick={toggle} className="p-2 rounded-lg text-fg-3 hover:text-fg hover:bg-surface-2" aria-label={hidden ? "Mostrar valores" : "Ocultar valores"} title={hidden ? "Mostrar valores" : "Ocultar valores"}>
          {hidden ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
        </button>
        <button onClick={() => setTheme(theme === "dark" ? "light" : "dark")} className="p-2 rounded-lg text-fg-3 hover:text-fg hover:bg-surface-2" aria-label="Alternar tema" title="Alternar tema">
          {theme === "dark" ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
        </button>
        <Link href="/notificacoes" className="relative p-2 rounded-lg text-fg-3 hover:text-fg hover:bg-surface-2" aria-label={`Notificações (${unread} novas)`}>
          <Bell className="size-[18px]" />
          {unread > 0 && <span className="absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full bg-critical text-[10px] font-semibold text-white grid place-items-center num">{unread > 99 ? "99+" : unread}</span>}
        </Link>
        <QuickActions trigger={<Button className="hidden sm:inline-flex ml-1" size="sm"><Plus className="size-4" /> Novo</Button>} />
        <DropdownPrimitive.Root>
          <DropdownPrimitive.Trigger asChild>
            <button className="ml-1 size-8 rounded-full bg-surface-3 border border-border text-[13px] font-semibold text-fg grid place-items-center" aria-label="Menu do usuário">{userName.slice(0, 1).toUpperCase()}</button>
          </DropdownPrimitive.Trigger>
          <DropdownPrimitive.Portal>
            <DropdownPrimitive.Content align="end" sideOffset={8} className="z-50 min-w-48 rounded-xl border border-border bg-surface p-1.5 shadow-2xl overlay-in">
              <p className="px-2.5 py-1.5 text-sm font-medium text-fg truncate">{userName}</p>
              <DropdownPrimitive.Item onSelect={() => router.push("/configuracoes")} className="rounded-lg px-2.5 py-2 text-sm cursor-pointer outline-none data-[highlighted]:bg-surface-2">Configurações</DropdownPrimitive.Item>
              <DropdownPrimitive.Item onSelect={async () => { await request("POST", "/api/auth/logout"); router.replace("/entrar"); router.refresh(); }} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-critical cursor-pointer outline-none data-[highlighted]:bg-surface-2">
                <LogOut className="size-4" /> Sair
              </DropdownPrimitive.Item>
            </DropdownPrimitive.Content>
          </DropdownPrimitive.Portal>
        </DropdownPrimitive.Root>
      </div>
    </header>
  );
}

function MobileFab() {
  return (
    <div className="sm:hidden fixed bottom-5 right-5 z-30" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <QuickActions align="end" trigger={<button className="size-14 rounded-2xl bg-brand text-brand-fg shadow-xl grid place-items-center" aria-label="Novo lançamento"><Plus className="size-6" /></button>} />
    </div>
  );
}

function FinanceGate({ children }: { children: React.ReactNode }) {
  const { data, error, reload } = useFinanceState();
  if (error && !data) return <ErrorState message={error.message} onRetry={reload} />;
  if (!data) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Carregando">
        <Skeleton className="h-8 w-56" />
        <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>
        <Skeleton className="h-72" />
      </div>
    );
  }
  return <div className="page-enter">{children}</div>;
}

export { createEngine };
