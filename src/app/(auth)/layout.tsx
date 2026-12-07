import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/auth";
import { Logo } from "@/components/layout/logo";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await currentUser()) redirect("/");
  return (
    <div className="min-h-dvh grid lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Logo />
        <div className="flex-1 flex items-center">
          <div className="w-full max-w-sm mx-auto page-enter">{children}</div>
        </div>
        <p className="text-xs text-fg-3">Seus dados ficam isolados na sua conta. Senhas são armazenadas apenas como hash.</p>
      </div>
      <div className="hidden lg:flex relative overflow-hidden border-l border-border bg-surface">
        <div className="absolute inset-0 opacity-[0.5]" style={{ backgroundImage: "linear-gradient(var(--border) 1px, transparent 1px), linear-gradient(90deg, var(--border) 1px, transparent 1px)", backgroundSize: "48px 48px" }} />
        <div className="relative m-auto max-w-md px-10">
          <p className="text-[13px] uppercase tracking-[0.18em] text-brand font-medium">Gestão financeira pessoal</p>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight text-fg leading-tight">Contas, cartões, investimentos e dívidas em um só lugar.</h2>
          <ul className="mt-8 space-y-3 text-sm text-fg-2">
            {["Saldos sempre recalculados a partir dos lançamentos", "Faturas que respeitam o fechamento de cada cartão", "Projeções com cenários e premissas editáveis", "Relatórios exportáveis em PDF, Excel e CSV"].map((t) => (
              <li key={t} className="flex gap-3"><span className="mt-2 size-1.5 rounded-full bg-brand shrink-0" />{t}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
