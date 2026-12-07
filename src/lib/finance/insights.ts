import { formatMoney, formatPercent, type Cents } from "../money";
import { addMonthsToKey, diffDays, dayOfWeek, endOfMonth, monthLabel, addDays } from "../dates";
import type { Engine } from "./engine";
import { monthlyEquivalent } from "./recurrence";
import { INVESTMENT_TYPE_LABEL } from "./investments";
import { budgetRows } from "./planning";

export type InsightSeverity = "positive" | "info" | "warning" | "critical";

export interface Insight {
  id: string;
  area: string;
  severity: InsightSeverity;
  title: string;
  description: string;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\d+\/\d+/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Análises determinísticas calculadas exclusivamente a partir dos dados cadastrados.
 * Nenhuma informação externa é inventada e nada constitui recomendação de investimento.
 */
export function generateInsights(engine: Engine): Insight[] {
  const out: Insight[] = [];
  const { currentMonth, today, data } = engine;
  const prevMonths = [1, 2, 3].map((i) => addMonthsToKey(currentMonth, -i));
  const cur = engine.monthStats(currentMonth);
  const prevStats = prevMonths.map((m) => engine.monthStats(m));
  const hasHistory = prevStats.some((s) => s.expense > 0 || s.income > 0);
  const lastMonth = prevStats[0];

  // 1. Aumento por categoria (mês anterior fechado vs. média dos 3 anteriores a ele)
  const base = [2, 3, 4].map((i) => engine.monthStats(addMonthsToKey(currentMonth, -i)));
  for (const [cat, value] of lastMonth.byCategory) {
    const history = base.map((s) => s.byCategory.get(cat) ?? 0);
    const mean = avg(history.filter((x) => x > 0));
    if (mean > 0 && value > mean * 1.25 && value - mean > 5000) {
      out.push({ id: `cat-up:${cat}`, area: "Despesas", severity: "warning", title: `Aumento em ${engine.categoryName(cat)}`, description: `Em ${monthLabel(lastMonth.month)} você gastou ${formatMoney(value)} em ${engine.categoryName(cat)}, ${formatPercent(((value - mean) / mean) * 100)} acima da média dos três meses anteriores (${formatMoney(Math.round(mean))}).` });
    }
  }
  // também no mês corrente, se já ultrapassou a média
  for (const [cat, value] of cur.byCategory) {
    const mean = avg(prevStats.map((s) => s.byCategory.get(cat) ?? 0).filter((x) => x > 0));
    if (mean > 0 && value > mean * 1.3 && value - mean > 5000) {
      out.push({ id: `cat-cur:${cat}`, area: "Despesas", severity: "warning", title: `${engine.categoryName(cat)} acima da média neste mês`, description: `Já são ${formatMoney(value)} em ${monthLabel(currentMonth)}, contra uma média de ${formatMoney(Math.round(mean))} nos últimos três meses.` });
    }
  }

  // 2. Gastos totais acima da média
  const meanExpense = avg(prevStats.map((s) => s.expense).filter((x) => x > 0));
  if (meanExpense > 0 && cur.expense > meanExpense * 1.1) {
    out.push({ id: "total-up", area: "Despesas", severity: "warning", title: "Despesas do mês acima da média", description: `As despesas realizadas em ${monthLabel(currentMonth)} somam ${formatMoney(cur.expense)}, ${formatPercent(((cur.expense - meanExpense) / meanExpense) * 100)} acima da média recente (${formatMoney(Math.round(meanExpense))}).` });
  }

  // 3. Possíveis duplicidades: mesma descrição e valor em até 3 dias
  const exp = engine.entries.filter((e) => e.kind === "expense" && e.date >= addDays(today, -60));
  const seen = new Set<string>();
  for (let i = 0; i < exp.length; i++) {
    for (let j = i + 1; j < exp.length; j++) {
      const a = exp[i], b = exp[j];
      if (a.amount !== b.amount || a.source !== b.source) continue;
      if (norm(a.description) !== norm(b.description) || !norm(a.description)) continue;
      if (a.recurrence || b.recurrence) continue;
      if (a.source === "card" && a.id.split(":")[0] === b.id.split(":")[0]) continue;
      if (Math.abs(diffDays(a.date, b.date)) > 3) continue;
      const key = [a.id, b.id].sort().join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ id: `dup:${key}`, area: "Lançamentos", severity: "warning", title: "Possível despesa duplicada", description: `"${a.description}" de ${formatMoney(a.amount)} aparece duas vezes em datas próximas. Verifique se não foi lançada em duplicidade.` });
    }
  }

  // 4. Assinaturas
  const subs = data.recurrences.filter((r) => r.is_subscription && r.status === "active" && r.kind === "expense");
  const subsMonthly = subs.reduce((s, r) => s + monthlyEquivalent(r.amount, r.frequency, r.interval_days), 0);
  const refIncome = cur.incomeExpected || lastMonth.income;
  if (subs.length) {
    const share = refIncome ? (subsMonthly / refIncome) * 100 : 0;
    const top = [...subs].sort((a, b) => monthlyEquivalent(b.amount, b.frequency, b.interval_days) - monthlyEquivalent(a.amount, a.frequency, a.interval_days))[0];
    out.push({
      id: "subs",
      area: "Assinaturas",
      severity: share > 10 ? "warning" : "info",
      title: share > 10 ? "Assinaturas pesam no orçamento" : "Custo das assinaturas",
      description: `${subs.length} assinatura(s) ativa(s) custam ${formatMoney(subsMonthly)} por mês (${formatMoney(subsMonthly * 12)} por ano)${refIncome ? `, ${formatPercent(share)} da renda do mês` : ""}. A mais cara é "${top.description}" (${formatMoney(monthlyEquivalent(top.amount, top.frequency, top.interval_days))}/mês).`,
    });
  }

  // 5. Comprometimento da renda
  if (cur.incomeExpected > 0) {
    const p = engine.committedPct;
    if (p >= 50) out.push({ id: "committed", area: "Renda", severity: p >= 70 ? "critical" : "warning", title: "Comprometimento elevado da renda", description: `Despesas fixas, parcelas de dívidas e faturas consomem ${formatPercent(p)} da renda prevista para o mês (${formatMoney(engine.committed)} de ${formatMoney(cur.incomeExpected)}).` });
    else out.push({ id: "committed", area: "Renda", severity: "positive", title: "Comprometimento da renda sob controle", description: `Obrigações fixas representam ${formatPercent(p)} da renda prevista do mês.` });
  }

  // 6. Risco de saldo negativo
  const negAccounts = engine.activeAccounts.filter((a) => (engine.balances.get(a.id) ?? 0) < 0);
  for (const a of negAccounts) out.push({ id: `neg:${a.id}`, area: "Saldo", severity: "critical", title: `Saldo negativo em ${a.name}`, description: `A conta está com saldo de ${formatMoney(engine.balances.get(a.id) ?? 0)}.` });
  if (engine.forecastEndOfMonth < 0) out.push({ id: "neg-forecast", area: "Saldo", severity: "critical", title: "Risco de saldo negativo no fim do mês", description: `Considerando pendências e faturas a vencer até ${endOfMonth(currentMonth).split("-").reverse().join("/")}, o saldo previsto é ${formatMoney(engine.forecastEndOfMonth)}.` });

  // 7. Capacidade de economia
  const prevRates = prevStats.filter((s) => s.income > 0).map((s) => s.savingsRate);
  if (lastMonth.income > 0 && prevRates.length >= 2) {
    const olderAvg = avg(prevStats.slice(1).filter((s) => s.income > 0).map((s) => s.savingsRate));
    if (lastMonth.savingsRate < olderAvg - 5) out.push({ id: "savings-down", area: "Economia", severity: "warning", title: "Redução da capacidade de economia", description: `A taxa de economia caiu para ${formatPercent(lastMonth.savingsRate)} em ${monthLabel(lastMonth.month)}, contra ${formatPercent(olderAvg)} em média nos meses anteriores.` });
    else if (lastMonth.savingsRate > olderAvg + 5) out.push({ id: "savings-up", area: "Economia", severity: "positive", title: "Economia em alta", description: `Você economizou ${formatPercent(lastMonth.savingsRate)} da renda em ${monthLabel(lastMonth.month)}, acima da média anterior (${formatPercent(olderAvg)}).` });
  }

  // 8. Reserva de emergência
  const essentialAvg = avg(prevStats.map((s) => s.essential || s.fixed).filter((x) => x > 0));
  const liquidInvest = engine.positions.filter((p) => ["daily", "d0", "d1"].includes(p.investment.liquidity)).reduce((s, p) => s + p.currentValue, 0);
  const reserve = Math.max(engine.totalBalance, 0) + liquidInvest;
  const target = data.user.settings.emergencyMonths || 6;
  if (essentialAvg > 0) {
    const months = reserve / essentialAvg;
    out.push({ id: "reserve", area: "Reserva", severity: months >= target ? "positive" : months >= target / 2 ? "info" : "warning", title: "Reserva de emergência", description: `Saldo em contas mais investimentos de liquidez diária (${formatMoney(reserve)}) cobrem ${months.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} meses do custo essencial médio (${formatMoney(Math.round(essentialAvg))}/mês). Meta configurada: ${target} meses.` });
  }

  // 9. Concentração de investimentos
  if (engine.totalInvested > 0) {
    const byType = new Map<string, Cents>();
    engine.positions.forEach((p) => byType.set(p.investment.type, (byType.get(p.investment.type) ?? 0) + p.currentValue));
    for (const [type, v] of byType) {
      const share = (v / engine.totalInvested) * 100;
      if (share >= 60 && byType.size > 0 && engine.positions.length > 1) out.push({ id: `conc-type:${type}`, area: "Investimentos", severity: "info", title: "Carteira concentrada por classe", description: `${INVESTMENT_TYPE_LABEL[type as keyof typeof INVESTMENT_TYPE_LABEL]} representa ${formatPercent(share)} da carteira. Concentração não é necessariamente um problema, mas aumenta a exposição a riscos específicos dessa classe.` });
    }
    for (const p of engine.positions) {
      const share = (p.currentValue / engine.totalInvested) * 100;
      if (share >= 35 && engine.positions.length > 2) out.push({ id: `conc-asset:${p.investment.id}`, area: "Investimentos", severity: "info", title: `Peso elevado de ${p.investment.ticker || p.investment.name}`, description: `Um único ativo responde por ${formatPercent(share)} do valor investido.` });
    }
  }

  // 10. Padrões de consumo
  if (hasHistory) {
    const recent = engine.entries.filter((e) => e.kind === "expense" && e.realized && e.source === "tx" && e.date >= addDays(today, -90));
    const weekend = recent.filter((e) => [0, 6].includes(dayOfWeek(e.date))).reduce((s, e) => s + e.amount, 0);
    const total = recent.reduce((s, e) => s + e.amount, 0);
    if (total > 0 && weekend / total > 0.4) out.push({ id: "weekend", area: "Padrões", severity: "info", title: "Gastos concentrados nos fins de semana", description: `${formatPercent((weekend / total) * 100)} das despesas dos últimos 90 dias (fora do cartão) ocorreram aos sábados e domingos.` });
    const byCat = new Map<string | null, Cents>();
    engine.entries.filter((e) => e.kind === "expense" && e.realized && e.date >= addDays(today, -90)).forEach((e) => byCat.set(e.categoryId, (byCat.get(e.categoryId) ?? 0) + e.amount));
    const all = [...byCat.values()].reduce((s, v) => s + v, 0);
    const topCat = [...byCat.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topCat && all > 0) out.push({ id: "top-cat", area: "Padrões", severity: "info", title: `Maior categoria: ${engine.categoryName(topCat[0])}`, description: `Nos últimos 90 dias, ${engine.categoryName(topCat[0])} somou ${formatMoney(topCat[1])} (${formatPercent((topCat[1] / all) * 100)} das despesas).` });
    const nonEssential = engine.entries.filter((e) => e.kind === "expense" && e.realized && !e.essential && e.date >= addDays(today, -90)).reduce((s, e) => s + e.amount, 0);
    if (all > 0 && nonEssential / all > 0.35) out.push({ id: "non-essential", area: "Padrões", severity: "info", title: "Parcela relevante de gastos não essenciais", description: `${formatPercent((nonEssential / all) * 100)} das despesas recentes foram marcadas como não essenciais (${formatMoney(nonEssential)} em 90 dias).` });
  }

  // 11. Orçamentos estourados
  for (const b of budgetRows(engine, currentMonth)) {
    if (b.level === "over") out.push({ id: `budget:${b.budgetId}`, area: "Orçamento", severity: "critical", title: `Orçamento de ${engine.categoryName(b.categoryId)} ultrapassado`, description: `Utilizado ${formatMoney(b.used)} de ${formatMoney(b.planned)} (${formatPercent(b.pct)}).` });
    else if (b.projected > b.planned && b.level !== "over") out.push({ id: `budget-proj:${b.budgetId}`, area: "Orçamento", severity: "warning", title: `${engine.categoryName(b.categoryId)} tende a ultrapassar o orçamento`, description: `No ritmo atual, a projeção é de ${formatMoney(b.projected)} para um limite de ${formatMoney(b.planned)}.` });
  }

  const order: Record<InsightSeverity, number> = { critical: 0, warning: 1, info: 2, positive: 3 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}
