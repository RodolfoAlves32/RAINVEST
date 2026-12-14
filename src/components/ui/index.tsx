"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as DropdownPrimitive from "@radix-ui/react-dropdown-menu";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { Loader2, X, MoreHorizontal, Inbox, AlertTriangle } from "lucide-react";
import { formatMoney, formatPercent } from "@/lib/money";
import { usePrivacy } from "@/components/providers";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/* ---------------------------------------------------------------- Botões */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type ButtonSize = "sm" | "md" | "lg" | "icon";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-brand text-brand-fg hover:bg-brand-strong shadow-sm",
  secondary: "bg-surface-2 text-fg hover:bg-surface-3 border border-border",
  outline: "border border-border-strong text-fg hover:bg-surface-2",
  ghost: "text-fg-2 hover:text-fg hover:bg-surface-2",
  danger: "bg-critical/10 text-critical hover:bg-critical/20 border border-critical/20",
};
const sizes: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
  lg: "h-11 px-5 text-[15px] gap-2",
  icon: "h-9 w-9 justify-center",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, className, children, disabled, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center rounded-lg font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-50 disabled:pointer-events-none select-none",
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      {loading && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
});

/* ---------------------------------------------------------------- Campos */

const inputBase =
  "w-full h-10 rounded-lg border border-border bg-surface px-3 text-sm text-fg placeholder:text-fg-3 outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-[var(--ring)] disabled:opacity-60 aria-[invalid=true]:border-critical";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(inputBase, className)} {...rest} />;
});

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cn(inputBase, "h-auto min-h-20 py-2", className)} {...rest} />;
});

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return (
    <select ref={ref} className={cn(inputBase, "pr-8 appearance-none bg-[length:16px] bg-[right_8px_center] bg-no-repeat", className)}
      style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%237a8486' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}
      {...rest}>
      {children}
    </select>
  );
});

export function Label({ children, htmlFor, className }: { children: React.ReactNode; htmlFor?: string; className?: string }) {
  return <label htmlFor={htmlFor} className={cn("text-[13px] font-medium text-fg-2", className)}>{children}</label>;
}

export function Field({ label, error, hint, children, className, htmlFor }: { label?: React.ReactNode; error?: string; hint?: React.ReactNode; children: React.ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && <Label htmlFor={htmlFor}>{label}</Label>}
      {children}
      {error ? <p className="text-xs text-critical" role="alert">{error}</p> : hint ? <p className="text-xs text-fg-3">{hint}</p> : null}
    </div>
  );
}

export function Switch({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: React.ReactNode; description?: React.ReactNode; disabled?: boolean }) {
  return (
    <label className={cn("flex items-start gap-3 cursor-pointer select-none", disabled && "opacity-50 pointer-events-none")}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cn("relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]", checked ? "bg-brand" : "bg-surface-3 border border-border-strong")}
      >
        <span className={cn("absolute top-1/2 -translate-y-1/2 size-3.5 rounded-full bg-white shadow transition-all", checked ? "left-[18px]" : "left-[3px]")} />
      </button>
      {(label || description) && (
        <span className="flex flex-col">
          {label && <span className="text-sm text-fg">{label}</span>}
          {description && <span className="text-xs text-fg-3">{description}</span>}
        </span>
      )}
    </label>
  );
}

/* ---------------------------------------------------------------- Superfícies */

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl border border-border bg-surface shadow-card", className)} {...rest}>{children}</div>;
}

export function CardHeader({ title, description, action, className }: { title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start justify-between gap-3 px-5 pt-4 pb-2", className)}>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-fg">{title}</h3>
        {description && <p className="text-xs text-fg-3 mt-0.5">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-fg">{title}</h1>
        {description && <p className="text-sm text-fg-3 mt-1">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

type Tone = "neutral" | "brand" | "positive" | "negative" | "warning" | "critical" | "info";
const tones: Record<Tone, string> = {
  neutral: "bg-surface-2 text-fg-2 border-border",
  brand: "bg-brand-soft text-brand-strong border-transparent",
  positive: "bg-positive/10 text-positive border-positive/20",
  negative: "bg-negative/10 text-negative border-negative/20",
  warning: "bg-warning/10 text-warning border-warning/25",
  critical: "bg-critical/10 text-critical border-critical/25",
  info: "bg-info/10 text-info border-info/20",
};
export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap", tones[tone], className)}>{children}</span>;
}

export function Progress({ value, tone = "brand", className, label }: { value: number; tone?: "brand" | "warning" | "critical"; className?: string; label?: string }) {
  const color = tone === "critical" ? "bg-critical" : tone === "warning" ? "bg-warning" : "bg-brand";
  return (
    <div className={cn("h-2 w-full rounded-full bg-surface-3 overflow-hidden", className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cn("h-full rounded-full transition-[width] duration-500", color)} style={{ width: `${Math.min(Math.max(value, 0), 100)}%` }} />
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: { value: T; label: React.ReactNode; count?: number }[]; className?: string }) {
  return (
    <div className={cn("inline-flex max-w-full overflow-x-auto scroll-thin rounded-lg border border-border bg-surface-2 p-0.5 gap-0.5", className)} role="tablist">
      {items.map((it) => (
        <button key={it.value} type="button" role="tab" aria-selected={value === it.value} onClick={() => onChange(it.value)}
          className={cn("h-8 px-3 rounded-md text-[13px] font-medium whitespace-nowrap transition-colors", value === it.value ? "bg-surface text-fg shadow-sm" : "text-fg-3 hover:text-fg")}>
          {it.label}
          {it.count !== undefined && <span className="ml-1.5 text-[11px] text-fg-3 num">{it.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- Valores */

export function Money({ value, className, signed, tone, currency }: { value: number; className?: string; signed?: boolean; tone?: "auto" | "none"; currency?: string }) {
  const color = tone === "auto" ? (value > 0 ? "text-positive" : value < 0 ? "text-negative" : "") : "";
  const txt = formatMoney(value, currency);
  return <span className={cn("num money-value", color, className)}>{signed && value > 0 ? `+${txt}` : txt}</span>;
}

export function Delta({ current, previous, invert, className }: { current: number; previous: number; invert?: boolean; className?: string }) {
  if (!previous) return <span className={cn("text-xs text-fg-3", className)}>sem base anterior</span>;
  const d = ((current - previous) / Math.abs(previous)) * 100;
  const good = invert ? d <= 0 : d >= 0;
  return <span className={cn("text-xs num font-medium", good ? "text-positive" : "text-negative", className)}>{d >= 0 ? "▲" : "▼"} {formatPercent(Math.abs(d))} <span className="text-fg-3 font-normal">vs. mês anterior</span></span>;
}

export function Stat({ label, value, sub, icon: Icon, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon?: React.ComponentType<{ className?: string }>; tone?: "positive" | "negative" | "warning" }) {
  return (
    <Card className="p-4 flex flex-col gap-1.5 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <span title={label} className="text-[12px] font-medium text-fg-3 uppercase tracking-wide truncate">{label}</span>
        {Icon && <Icon className={cn("size-4 shrink-0", tone === "positive" ? "text-positive" : tone === "negative" ? "text-negative" : tone === "warning" ? "text-warning" : "text-fg-3")} />}
      </div>
      <div className="text-xl font-semibold text-fg truncate">{value}</div>
      {sub && <div className="text-xs text-fg-3 truncate">{sub}</div>}
    </Card>
  );
}

/* ---------------------------------------------------------------- Estados */

export function EmptyState({ icon: Icon = Inbox, title, description, action, className }: { icon?: React.ComponentType<{ className?: string }>; title: string; description?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center text-center gap-2 py-12 px-6", className)}>
      <div className="size-11 rounded-xl bg-surface-2 border border-border grid place-items-center mb-1"><Icon className="size-5 text-fg-3" /></div>
      <p className="text-sm font-medium text-fg">{title}</p>
      {description && <p className="text-sm text-fg-3 max-w-sm">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <EmptyState icon={AlertTriangle} title="Não foi possível carregar" description={message} action={onRetry && <Button variant="secondary" onClick={onRetry}>Tentar novamente</Button>} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-surface-2", className)} />;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-5 animate-spin text-fg-3", className)} />;
}

/* ---------------------------------------------------------------- Diálogo */

export function Modal({ open, onOpenChange, title, description, children, footer, size = "md" }: {
  open: boolean; onOpenChange: (v: boolean) => void; title: React.ReactNode; description?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; size?: "sm" | "md" | "lg" | "xl";
}) {
  const w = { sm: "sm:max-w-sm", md: "sm:max-w-lg", lg: "sm:max-w-2xl", xl: "sm:max-w-4xl" }[size];
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] overlay-in" />
        <DialogPrimitive.Content
          className={cn(
            "fixed z-50 flex flex-col bg-surface border border-border shadow-2xl dialog-in focus:outline-none",
            "inset-x-0 bottom-0 max-h-[92dvh] rounded-t-2xl pb-[env(safe-area-inset-bottom)] sm:pb-0",
            "sm:inset-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:w-[calc(100vw-2rem)] sm:max-h-[88dvh] sm:rounded-2xl",
            w,
          )}
        >
          <div className="flex items-start justify-between gap-4 px-5 pt-5 pb-3 border-b border-border">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-base font-semibold text-fg">{title}</DialogPrimitive.Title>
              {description ? <DialogPrimitive.Description className="text-sm text-fg-3 mt-0.5">{description}</DialogPrimitive.Description> : <DialogPrimitive.Description className="sr-only">Formulário</DialogPrimitive.Description>}
            </div>
            <DialogPrimitive.Close className="rounded-md p-1 text-fg-3 hover:text-fg hover:bg-surface-2" aria-label="Fechar"><X className="size-4" /></DialogPrimitive.Close>
          </div>
          <div className="flex-1 overflow-y-auto scroll-thin px-5 py-4">{children}</div>
          {footer && <div className="flex justify-end gap-2 px-5 py-3 border-t border-border bg-surface-2/50 rounded-b-2xl">{footer}</div>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/* Confirmação global (promessa) */
type ConfirmOpts = { title: string; description?: React.ReactNode; confirmLabel?: string; danger?: boolean };
const ConfirmCtx = React.createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export const useConfirm = () => React.useContext(ConfirmCtx);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = React.useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), []);
  const close = (v: boolean) => { state?.resolve(v); setState(null); };
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      <Modal open={!!state} onOpenChange={(o) => !o && close(false)} title={state?.title ?? ""} size="sm"
        footer={<><Button variant="ghost" onClick={() => close(false)}>Cancelar</Button><Button variant={state?.danger ? "danger" : "primary"} onClick={() => close(true)} autoFocus>{state?.confirmLabel ?? "Confirmar"}</Button></>}>
        <div className="text-sm text-fg-2">{state?.description}</div>
      </Modal>
    </ConfirmCtx.Provider>
  );
}

/* ---------------------------------------------------------------- Menu de ações */

export function RowMenu({ items, label = "Ações" }: { items: ({ label: string; onSelect: () => void; danger?: boolean; icon?: React.ComponentType<{ className?: string }>; hidden?: boolean })[]; label?: string }) {
  return (
    <DropdownPrimitive.Root>
      <DropdownPrimitive.Trigger asChild>
        <button className="rounded-md p-1.5 text-fg-3 hover:text-fg hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]" aria-label={label} onClick={(e) => e.stopPropagation()}>
          <MoreHorizontal className="size-4" />
        </button>
      </DropdownPrimitive.Trigger>
      <DropdownPrimitive.Portal>
        <DropdownPrimitive.Content align="end" sideOffset={4} className="z-50 min-w-44 rounded-lg border border-border bg-surface p-1 shadow-xl overlay-in" onClick={(e) => e.stopPropagation()}>
          {items.filter((i) => !i.hidden).map((i) => (
            <DropdownPrimitive.Item key={i.label} onSelect={i.onSelect}
              className={cn("flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm cursor-pointer outline-none data-[highlighted]:bg-surface-2", i.danger ? "text-critical" : "text-fg")}>
              {i.icon && <i.icon className="size-4 opacity-70" />}
              {i.label}
            </DropdownPrimitive.Item>
          ))}
        </DropdownPrimitive.Content>
      </DropdownPrimitive.Portal>
    </DropdownPrimitive.Root>
  );
}

export function Dot({ color, className }: { color: string; className?: string }) {
  return <span className={cn("inline-block size-2.5 rounded-full shrink-0", className)} style={{ background: color }} />;
}

/** Envolve valores numéricos em texto para respeitar o modo privacidade. */
export function Private({ children }: { children: React.ReactNode }) {
  const { hidden } = usePrivacy();
  return <span className={cn("money-value", hidden && "blur-[7px] select-none")}>{children}</span>;
}
