/**
 * Utilitários monetários. Todos os valores trafegam como inteiros em CENTAVOS.
 * Nenhum cálculo financeiro usa ponto flutuante sobre reais; quando há
 * multiplicação por taxas, o resultado é arredondado para centavos imediatamente.
 */

export type Cents = number;

/** Arredondamento "half away from zero" para centavos. */
export function roundCents(value: number): Cents {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? -Math.round(-value) : Math.round(value);
}

export function sum(values: Cents[]): Cents {
  let t = 0;
  for (const v of values) t += v;
  return t;
}

/** Multiplica um valor em centavos por um fator (ex.: taxa) e arredonda. */
export function mulRate(cents: Cents, factor: number): Cents {
  return roundCents(cents * factor);
}

/**
 * Divide um valor em N parcelas inteiras cuja soma é exatamente o total.
 * Os centavos restantes são somados à primeira parcela (convenção de mercado).
 */
export function splitInstallments(total: Cents, n: number): Cents[] {
  if (n < 1 || !Number.isInteger(n)) throw new Error("Número de parcelas inválido");
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const base = Math.floor(abs / n);
  const rest = abs - base * n;
  return Array.from({ length: n }, (_, i) => sign * (base + (i === 0 ? rest : 0)));
}

/** Converte texto digitado ("1.234,56", "1234.56", "R$ 10") em centavos. Retorna null se inválido. */
export function parseMoney(input: string | number | null | undefined): Cents | null {
  if (input === null || input === undefined) return null;
  if (typeof input === "number") return Number.isFinite(input) ? roundCents(input * 100) : null;
  let s = input.trim().replace(/R\$|\s|BRL/gi, "");
  if (!s) return null;
  let negative = false;
  if (s.startsWith("(") && s.endsWith(")")) { negative = true; s = s.slice(1, -1); }
  if (s.startsWith("-")) { negative = true; s = s.slice(1); }
  if (s.endsWith("-")) { negative = true; s = s.slice(0, -1); }
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    // o último separador é o decimal
    if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (lastComma > -1) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (lastDot > -1) {
    // só pontos: "1.234.567" ou "1.234" => milhar (convenção brasileira); "12.5" => decimal
    const parts = s.split(".");
    if (parts.length > 2 || parts[1].length === 3) s = parts.join("");
  }
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const [intPart, decPart = ""] = s.split(".");
  const dec = (decPart + "00").slice(0, 2);
  const extra = decPart.length > 2 ? Number(decPart[2]) : 0;
  let cents = Number(intPart) * 100 + Number(dec);
  if (extra >= 5) cents += 1;
  return negative ? -cents : cents;
}

const formatters = new Map<string, Intl.NumberFormat>();
function fmt(currency: string) {
  let f = formatters.get(currency);
  if (!f) {
    f = new Intl.NumberFormat("pt-BR", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });
    formatters.set(currency, f);
  }
  return f;
}

export function formatMoney(cents: Cents, currency = "BRL"): string {
  return fmt(currency).format(cents / 100).replace(/ /g, " ");
}

/** Formato compacto para eixos de gráficos (ex.: R$ 12,3 mil). */
export function formatMoneyCompact(cents: Cents): string {
  const v = cents / 100;
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}R$ ${(abs / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (abs >= 1_000) return `${sign}R$ ${(abs / 1_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return `${sign}R$ ${abs.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
}

/** Valor em centavos para texto editável "1.234,56". */
export function centsToInput(cents: Cents | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  return (cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatPercent(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return "—";
  return `${value.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
}

export function pct(part: number, whole: number): number {
  if (!whole) return 0;
  return (part / whole) * 100;
}
