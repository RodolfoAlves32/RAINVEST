/**
 * Datas são manipuladas como strings ISO "AAAA-MM-DD" (sem hora) para evitar
 * deslocamentos de fuso. "Hoje" é sempre calculado em America/Sao_Paulo.
 */

export const TIMEZONE = "America/Sao_Paulo";
export type ISODate = string; // AAAA-MM-DD
export type MonthKey = string; // AAAA-MM

export function todayISO(timeZone = TIMEZONE, now: Date = new Date()): ISODate {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function parseISO(d: ISODate): { y: number; m: number; d: number } {
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  return { y, m, d: day };
}

export function isValidISO(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const { y, m, d: day } = parseISO(d);
  return m >= 1 && m <= 12 && day >= 1 && day <= daysInMonth(y, m);
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const pad = (n: number, l = 2) => String(n).padStart(l, "0");

export function makeISO(y: number, m: number, d: number): ISODate {
  // normaliza estouros de mês
  const yy = y + Math.floor((m - 1) / 12);
  const mm = ((((m - 1) % 12) + 12) % 12) + 1;
  const dd = Math.min(Math.max(d, 1), daysInMonth(yy, mm));
  return `${pad(yy, 4)}-${pad(mm)}-${pad(dd)}`;
}

export function monthKey(d: ISODate): MonthKey {
  return d.slice(0, 7);
}

export function addMonthsToKey(key: MonthKey, n: number): MonthKey {
  const [y, m] = key.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${pad(Math.floor(total / 12), 4)}-${pad((total % 12) + 1)}`;
}

export function monthDiff(a: MonthKey, b: MonthKey): number {
  const [ya, ma] = a.split("-").map(Number);
  const [yb, mb] = b.split("-").map(Number);
  return (yb * 12 + mb) - (ya * 12 + ma);
}

/** Soma meses preservando o dia original (limitado ao último dia do mês). */
export function addMonths(d: ISODate, n: number, anchorDay?: number): ISODate {
  const { y, m, d: day } = parseISO(d);
  return makeISO(y, m + n, anchorDay ?? day);
}

export function addDays(d: ISODate, n: number): ISODate {
  const { y, m, d: day } = parseISO(d);
  const t = new Date(Date.UTC(y, m - 1, day + n));
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function diffDays(from: ISODate, to: ISODate): number {
  const a = parseISO(from), b = parseISO(to);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000);
}

export function dayOfWeek(d: ISODate): number {
  const { y, m, d: day } = parseISO(d);
  return new Date(Date.UTC(y, m - 1, day)).getUTCDay();
}

export function startOfMonth(key: MonthKey): ISODate { return `${key}-01`; }
export function endOfMonth(key: MonthKey): ISODate {
  const [y, m] = key.split("-").map(Number);
  return makeISO(y, m, daysInMonth(y, m));
}

export function startOfWeek(d: ISODate): ISODate { return addDays(d, -dayOfWeek(d)); }

/** DD/MM/AAAA */
export function formatDate(d: ISODate | null | undefined): string {
  if (!d) return "—";
  const { y, m, d: day } = parseISO(d);
  return `${pad(day)}/${pad(m)}/${pad(y, 4)}`;
}

/** Converte DD/MM/AAAA (ou variações) / AAAA-MM-DD / AAAAMMDD em ISO. */
export function parseBRDate(input: string): ISODate | null {
  const s = input.trim();
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    const iso = `${pad(y, 4)}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
    return isValidISO(iso) ? iso : null;
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return isValidISO(`${m[1]}-${m[2]}-${m[3]}`) ? `${m[1]}-${m[2]}-${m[3]}` : null;
  m = s.match(/^(\d{4})(\d{2})(\d{2})/);
  if (m) return isValidISO(`${m[1]}-${m[2]}-${m[3]}`) ? `${m[1]}-${m[2]}-${m[3]}` : null;
  return null;
}

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export function monthLabel(key: MonthKey, short = false): string {
  const [y, m] = key.split("-").map(Number);
  return short ? `${MONTHS_SHORT[m - 1]}/${String(y).slice(2)}` : `${MONTHS[m - 1]} de ${y}`;
}

/** Rótulo do mês com inicial maiúscula (ex.: "Janeiro de 2027"). */
export function monthTitle(key: MonthKey): string {
  const l = monthLabel(key);
  return l.charAt(0).toUpperCase() + l.slice(1);
}

export const WEEKDAYS_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function monthRange(from: MonthKey, to: MonthKey): MonthKey[] {
  const out: MonthKey[] = [];
  let k = from;
  let guard = 0;
  while (k <= to && guard++ < 1200) { out.push(k); k = addMonthsToKey(k, 1); }
  return out;
}
