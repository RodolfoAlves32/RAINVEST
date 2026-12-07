import { roundCents, type Cents } from "../money";
import type { ISODate } from "../dates";
import type { Investment, InvestmentMovement, InvestmentType, Valuation } from "../types";

export const INVESTMENT_TYPE_LABEL: Record<InvestmentType, string> = {
  treasury: "Tesouro Direto",
  cdb: "CDB",
  lci_lca: "LCI / LCA",
  stock: "Ações",
  fii: "Fundos imobiliários",
  etf: "ETFs",
  fund: "Fundos de investimento",
  crypto: "Criptomoedas",
  international: "Internacional",
  pension: "Previdência privada",
  other: "Outros",
};

export interface Position {
  investment: Investment;
  quantity: number;
  avgPrice: number | null; // centavos por unidade
  costBasis: Cents; // valor aplicado remanescente
  totalContributed: Cents;
  totalWithdrawn: Cents;
  realizedGain: Cents;
  income: Cents; // dividendos / rendimentos recebidos
  currentValue: Cents;
  profit: Cents; // valor atual − custo
  profitPct: number;
  totalReturn: Cents; // profit + realizado + proventos
  movements: InvestmentMovement[];
}

/**
 * Posição pelo método do custo médio.
 * - Compra: soma quantidade e custo.
 * - Venda (modo quantidade): baixa custo proporcional à quantidade vendida; ganho realizado = valor − custo baixado.
 * - Resgate (modo manual, sem quantidade): baixa o custo até o valor resgatado (capital primeiro).
 */
export function computePosition(inv: Investment, movements: InvestmentMovement[], upTo?: ISODate): Position {
  const mv = movements
    .filter((m) => m.investment_id === inv.id && (!upTo || m.date <= upTo))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  let qty = 0, cost = 0, realized = 0, income = 0, contributed = 0, withdrawn = 0;
  for (const m of mv) {
    if (m.kind === "buy") { qty += Number(m.quantity) || 0; cost += m.amount; contributed += m.amount; }
    else if (m.kind === "sell") {
      withdrawn += m.amount;
      let out: number;
      if (inv.valuation_mode === "quantity" && qty > 0) {
        const q = Math.min(Number(m.quantity) || 0, qty);
        out = roundCents((cost * q) / qty);
        qty -= q;
      } else out = Math.min(cost, m.amount);
      cost -= out;
      realized += m.amount - out;
    } else income += m.amount;
  }
  if (Math.abs(qty) < 1e-9) qty = 0;
  let currentValue: Cents;
  if (inv.valuation_mode === "quantity") {
    currentValue = inv.current_price !== null && inv.current_price !== undefined ? roundCents(qty * Number(inv.current_price)) : cost;
  } else currentValue = inv.current_value ?? cost;
  if (!inv.active) currentValue = 0;
  const profit = currentValue - cost;
  return {
    investment: inv,
    quantity: qty,
    avgPrice: qty > 0 ? cost / qty : null,
    costBasis: cost,
    totalContributed: contributed,
    totalWithdrawn: withdrawn,
    realizedGain: realized,
    income,
    currentValue,
    profit,
    profitPct: cost > 0 ? (profit / cost) * 100 : 0,
    totalReturn: profit + realized + income,
    movements: mv,
  };
}

/** Valor estimado em uma data passada: última avaliação registrada ou custo naquela data. */
export function valueAt(inv: Investment, movements: InvestmentMovement[], valuations: Valuation[], date: ISODate): Cents {
  const pos = computePosition(inv, movements, date);
  const last = valuations
    .filter((v) => v.entity === "investment" && v.entity_id === inv.id && v.date <= date)
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  if (pos.costBasis === 0 && pos.quantity === 0) return 0;
  return last ? last.value : pos.costBasis;
}
