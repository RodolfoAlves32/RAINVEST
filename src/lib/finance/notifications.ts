import { formatMoney } from "../money";
import { addDays, diffDays, formatDate } from "../dates";
import type { NotificationPrefs } from "../types";
import type { Engine } from "./engine";
import { expectedDate } from "./ledger";
import { budgetRows } from "./planning";

export const NOTIFICATION_TYPES = {
  due_soon: { label: "Contas próximas do vencimento", hasDays: true, defaultDays: 3 },
  overdue: { label: "Contas vencidas", hasDays: false, defaultDays: 0 },
  invoice_closing: { label: "Fechamento de faturas", hasDays: true, defaultDays: 3 },
  card_due: { label: "Vencimento de cartões", hasDays: true, defaultDays: 5 },
  budget_exceeded: { label: "Orçamentos ultrapassados", hasDays: false, defaultDays: 0 },
  goal_reached: { label: "Metas alcançadas", hasDays: false, defaultDays: 0 },
  negative_balance: { label: "Previsão de saldo negativo", hasDays: false, defaultDays: 0 },
  income_not_received: { label: "Receitas não recebidas", hasDays: false, defaultDays: 0 },
  investment_maturity: { label: "Vencimentos de investimentos", hasDays: true, defaultDays: 15 },
} as const;

export type NotificationType = keyof typeof NOTIFICATION_TYPES;

export function defaultNotificationPrefs(): NotificationPrefs {
  const out: NotificationPrefs = {};
  for (const [k, v] of Object.entries(NOTIFICATION_TYPES)) out[k] = { enabled: true, days: v.defaultDays };
  return out;
}

export interface AppNotification {
  key: string;
  type: NotificationType;
  severity: "info" | "warning" | "critical" | "positive";
  title: string;
  message: string;
  date: string;
  href: string;
}

export function buildNotifications(engine: Engine): AppNotification[] {
  const prefs = { ...defaultNotificationPrefs(), ...(engine.data.user.settings.notifications ?? {}) };
  const on = (t: NotificationType) => prefs[t]?.enabled !== false;
  const days = (t: NotificationType) => prefs[t]?.days ?? NOTIFICATION_TYPES[t].defaultDays;
  const { today, data } = engine;
  const out: AppNotification[] = [];

  for (const t of engine.openTxs) {
    const d = expectedDate(t);
    const left = diffDays(today, d);
    if (t.kind === "income") {
      if (on("income_not_received") && d < today) out.push({ key: `income_nr:${t.id}:${d}`, type: "income_not_received", severity: "warning", title: "Receita não recebida", message: `${t.description} (${formatMoney(engine.openAmount(t))}) era esperada em ${formatDate(d)}.`, date: d, href: "/pendencias" });
      continue;
    }
    if (t.kind !== "expense" && t.kind !== "debt_payment") continue;
    if (d < today && on("overdue")) out.push({ key: `overdue:${t.id}:${d}`, type: "overdue", severity: "critical", title: "Conta vencida", message: `${t.description} (${formatMoney(engine.openAmount(t))}) venceu em ${formatDate(d)}.`, date: d, href: "/pendencias" });
    else if (left >= 0 && left <= days("due_soon") && on("due_soon")) out.push({ key: `due:${t.id}:${d}`, type: "due_soon", severity: left === 0 ? "warning" : "info", title: left === 0 ? "Vence hoje" : `Vence em ${left} dia(s)`, message: `${t.description} — ${formatMoney(engine.openAmount(t))} em ${formatDate(d)}.`, date: d, href: "/pendencias" });
  }

  for (const c of engine.cards) {
    for (const inv of c.invoices) {
      const toClose = diffDays(today, inv.closing);
      if (on("invoice_closing") && inv.status === "open" && toClose >= 0 && toClose <= days("invoice_closing") && inv.total > 0)
        out.push({ key: `close:${c.card.id}:${inv.key}`, type: "invoice_closing", severity: "info", title: `Fatura ${c.card.name} fecha em ${toClose} dia(s)`, message: `Total parcial de ${formatMoney(inv.total)}. Fechamento em ${formatDate(inv.closing)}.`, date: inv.closing, href: "/cartoes" });
      const toDue = diffDays(today, inv.due);
      if (on("card_due") && inv.remaining > 0 && inv.status !== "future" && inv.status !== "open") {
        if (toDue < 0) out.push({ key: `carddue-late:${c.card.id}:${inv.key}`, type: "card_due", severity: "critical", title: `Fatura ${c.card.name} vencida`, message: `Restam ${formatMoney(inv.remaining)} da fatura com vencimento em ${formatDate(inv.due)}.`, date: inv.due, href: "/cartoes" });
        else if (toDue <= days("card_due")) out.push({ key: `carddue:${c.card.id}:${inv.key}`, type: "card_due", severity: "warning", title: `Fatura ${c.card.name} vence em ${toDue} dia(s)`, message: `Valor em aberto: ${formatMoney(inv.remaining)} — vencimento ${formatDate(inv.due)}.`, date: inv.due, href: "/cartoes" });
      }
    }
  }

  if (on("budget_exceeded")) for (const b of budgetRows(engine, engine.currentMonth)) {
    if (b.level === "over") out.push({ key: `budget:${b.budgetId}:${Math.floor(b.pct / 10)}`, type: "budget_exceeded", severity: "critical", title: `Orçamento ultrapassado: ${engine.categoryName(b.categoryId)}`, message: `${formatMoney(b.used)} utilizados de ${formatMoney(b.planned)}.`, date: today, href: "/orcamentos" });
    else if (b.level === "warning") out.push({ key: `budget-warn:${b.budgetId}`, type: "budget_exceeded", severity: "warning", title: `Orçamento próximo do limite: ${engine.categoryName(b.categoryId)}`, message: `${b.pct.toFixed(0)}% do orçamento utilizado.`, date: today, href: "/orcamentos" });
  }

  if (on("goal_reached")) for (const g of engine.goalProgress()) {
    if (g.reached && g.goal.status !== "archived") out.push({ key: `goal:${g.goal.id}`, type: "goal_reached", severity: "positive", title: `Meta alcançada: ${g.goal.name}`, message: `Você acumulou ${formatMoney(g.accumulated)} de ${formatMoney(g.goal.target_amount)}.`, date: today, href: "/metas" });
  }

  if (on("negative_balance")) {
    if (engine.forecastEndOfMonth < 0) out.push({ key: `neg:${engine.currentMonth}`, type: "negative_balance", severity: "critical", title: "Previsão de saldo negativo", message: `O saldo previsto para o fim do mês é ${formatMoney(engine.forecastEndOfMonth)}.`, date: today, href: "/planejamento" });
    for (const a of engine.activeAccounts) {
      const b = engine.balances.get(a.id) ?? 0;
      if (b < 0) out.push({ key: `negacc:${a.id}:${today}`, type: "negative_balance", severity: "critical", title: `Saldo negativo: ${a.name}`, message: `Saldo atual de ${formatMoney(b)}.`, date: today, href: "/contas" });
    }
  }

  if (on("investment_maturity")) for (const i of data.investments) {
    if (!i.active || !i.maturity_date) continue;
    const left = diffDays(today, i.maturity_date);
    if (left >= 0 && left <= days("investment_maturity")) out.push({ key: `mat:${i.id}`, type: "investment_maturity", severity: "info", title: `Investimento vence em ${left} dia(s)`, message: `${i.name} vence em ${formatDate(i.maturity_date)}.`, date: i.maturity_date, href: "/investimentos" });
  }

  const rank = { critical: 0, warning: 1, info: 2, positive: 3 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity] || (a.date < b.date ? -1 : 1));
}

export { addDays };
