import { roundCents, type Cents } from "../money";
import { addDays, addMonths, type ISODate } from "../dates";
import type { Frequency, Recurrence } from "../types";

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  weekly: "Semanal",
  monthly: "Mensal",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  annual: "Anual",
  custom: "Personalizada",
};

const MONTH_STEP: Partial<Record<Frequency, number>> = { monthly: 1, quarterly: 3, semiannual: 6, annual: 12 };

/** Próxima ocorrência a partir de `date`, ancorada no dia da data inicial. */
export function nextOccurrence(date: ISODate, frequency: Frequency, intervalDays: number | null, anchorDay?: number): ISODate {
  if (frequency === "weekly") return addDays(date, 7);
  if (frequency === "custom") return addDays(date, Math.max(intervalDays ?? 30, 1));
  return addMonths(date, MONTH_STEP[frequency] ?? 1, anchorDay);
}

/** Ocorrências da recorrência entre `from` e `to` (inclusive), a partir de next_date. */
export function occurrencesBetween(r: Pick<Recurrence, "next_date" | "frequency" | "interval_days" | "end_date" | "start_date">, from: ISODate, to: ISODate, limit = 400): ISODate[] {
  const out: ISODate[] = [];
  const anchor = Number(r.start_date.slice(8, 10));
  let d = r.next_date;
  let guard = 0;
  while (d <= to && guard++ < limit) {
    if (r.end_date && d > r.end_date) break;
    if (d >= from) out.push(d);
    d = nextOccurrence(d, r.frequency, r.interval_days, anchor);
  }
  return out;
}

/** Custo mensal equivalente de uma recorrência. */
export function monthlyEquivalent(amount: Cents, frequency: Frequency, intervalDays: number | null): Cents {
  switch (frequency) {
    case "weekly": return roundCents((amount * 52) / 12);
    case "monthly": return amount;
    case "quarterly": return roundCents(amount / 3);
    case "semiannual": return roundCents(amount / 6);
    case "annual": return roundCents(amount / 12);
    case "custom": return roundCents((amount * 365.25) / 12 / Math.max(intervalDays ?? 30, 1));
  }
}

export function annualEquivalent(amount: Cents, frequency: Frequency, intervalDays: number | null): Cents {
  switch (frequency) {
    case "weekly": return amount * 52;
    case "monthly": return amount * 12;
    case "quarterly": return amount * 4;
    case "semiannual": return amount * 2;
    case "annual": return amount;
    case "custom": return roundCents((amount * 365.25) / Math.max(intervalDays ?? 30, 1));
  }
}
