import { parseMoney, type Cents } from "./money";
import { diffDays, parseBRDate, type ISODate } from "./dates";
import type { Category, Transaction } from "./types";

export interface ImportRow {
  line: number;
  date: ISODate | null;
  description: string;
  amount: Cents | null; // positivo = entrada, negativo = saída
  externalId?: string;
  raw: Record<string, string>;
}

export interface ColumnMapping {
  date: string;
  description: string;
  amount?: string; // coluna única com sinal
  credit?: string; // colunas separadas
  debit?: string;
  invertSign?: boolean;
}

/** Sugere o mapeamento de colunas a partir dos cabeçalhos. */
export function guessMapping(headers: string[]): ColumnMapping {
  const find = (...keys: string[]) => headers.find((h) => keys.some((k) => h.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(k))) ?? "";
  const credit = find("credito", "entrada");
  const debit = find("debito", "saida");
  return {
    date: find("data", "date", "dt"),
    description: find("descri", "historico", "lancamento", "memo", "estabelecimento", "title", "nome"),
    amount: find("valor", "amount", "quantia", "montante") || undefined,
    credit: credit || undefined,
    debit: debit || undefined,
  };
}

export function applyMapping(records: Record<string, string>[], map: ColumnMapping): ImportRow[] {
  return records.map((r, idx) => {
    let amount: Cents | null = null;
    if (map.amount) amount = parseMoney(r[map.amount] ?? "");
    else {
      const c = map.credit ? parseMoney(r[map.credit] ?? "") : null;
      const d = map.debit ? parseMoney(r[map.debit] ?? "") : null;
      if (c) amount = Math.abs(c);
      else if (d) amount = -Math.abs(d);
    }
    if (amount !== null && map.invertSign) amount = -amount;
    return {
      line: idx + 2,
      date: parseBRDate(r[map.date] ?? ""),
      description: (r[map.description] ?? "").trim(),
      amount,
      raw: r,
    };
  });
}

/** Parser OFX (SGML 1.x e XML 2.x) — extrai STMTTRN. */
export function parseOFX(text: string): ImportRow[] {
  const rows: ImportRow[] = [];
  const blocks = text.split(/<STMTTRN>/i).slice(1);
  const tag = (block: string, name: string) => {
    const m = block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, "i"));
    return m ? m[1].trim() : "";
  };
  blocks.forEach((b, idx) => {
    const block = b.split(/<\/STMTTRN>/i)[0];
    const dt = tag(block, "DTPOSTED");
    const amt = tag(block, "TRNAMT").replace(",", ".");
    const memo = tag(block, "MEMO") || tag(block, "NAME");
    const fitid = tag(block, "FITID");
    const value = Number(amt);
    rows.push({
      line: idx + 1,
      date: parseBRDate(dt.slice(0, 8)),
      description: memo,
      amount: Number.isFinite(value) && amt !== "" ? Math.round(value * 100) : null,
      externalId: fitid || undefined,
      raw: { DTPOSTED: dt, TRNAMT: amt, MEMO: memo, FITID: fitid },
    });
  });
  return rows;
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Possível duplicidade: mesmo FITID, ou mesmo valor absoluto, data até 2 dias e descrição semelhante. */
export function findDuplicate(row: ImportRow, existing: Transaction[]): Transaction | undefined {
  if (row.amount === null || !row.date) return undefined;
  if (row.externalId) {
    const byId = existing.find((t) => t.external_id === row.externalId);
    if (byId) return byId;
  }
  const abs = Math.abs(row.amount);
  const d = norm(row.description);
  return existing.find((t) => {
    if (t.amount !== abs) return false;
    const td = t.paid_date ?? t.due_date ?? t.date;
    if (Math.abs(diffDays(td, row.date!)) > 2) return false;
    const n = norm(t.description);
    return n === d || n.includes(d) || d.includes(n) || n.split(" ")[0] === d.split(" ")[0];
  });
}

const KEYWORDS: Record<string, string[]> = {
  "Alimentação": ["mercado", "supermercado", "padaria", "acougue", "hortifruti", "atacadao", "assai", "carrefour", "pao de acucar"],
  "Restaurantes": ["restaurante", "ifood", "lanchonete", "pizzaria", "burger", "bar ", "cafe", "rappi"],
  "Transporte": ["uber", "99 ", "posto", "combustivel", "shell", "ipiranga", "estacionamento", "pedagio", "metro", "onibus"],
  "Saúde": ["farmacia", "drogaria", "droga", "hospital", "clinica", "laboratorio", "unimed", "amil", "dentista"],
  "Assinaturas": ["netflix", "spotify", "prime video", "disney", "hbo", "max ", "youtube", "apple com", "google storage", "icloud", "deezer", "globoplay"],
  "Internet": ["vivo", "claro", "tim ", "oi ", "net ", "internet", "fibra"],
  "Energia": ["energia", "enel", "cemig", "light", "copel", "celesc", "coelba", "eletropaulo", "neoenergia"],
  "Água": ["sabesp", "agua", "saneamento", "cedae", "copasa", "sanepar"],
  "Academia": ["academia", "smart fit", "smartfit", "bluefit", "gympass", "wellhub"],
  "Educação": ["escola", "faculdade", "curso", "udemy", "alura", "livraria", "colegio"],
  "Moradia": ["aluguel", "condominio", "iptu", "imobiliaria"],
  "Impostos": ["darf", "imposto", "ipva", "receita federal", "tributo"],
  "Lazer": ["cinema", "ingresso", "show", "teatro", "steam", "playstation"],
  "Viagens": ["hotel", "airbnb", "booking", "latam", "gol ", "azul ", "decolar", "passagem"],
  "Compras": ["amazon", "mercado livre", "mercadolivre", "shopee", "magalu", "magazine", "americanas", "shein", "aliexpress"],
  "Salário": ["salario", "folha", "pagamento salario", "proventos"],
  "Rendimentos": ["rendimento", "rend pago", "juros"],
  "Dividendos": ["dividendo", "jcp", "juros sobre capital"],
  "Reembolsos": ["reembolso", "estorno"],
};

/**
 * Categorização automática: primeiro pelo histórico do próprio usuário (mesma descrição já categorizada),
 * depois por palavras-chave. Retorna o id da categoria ou null.
 */
export function autoCategorize(description: string, kind: "income" | "expense", categories: Category[], history: Transaction[]): string | null {
  const d = norm(description);
  if (!d) return null;
  const prev = history.find((t) => t.category_id && norm(t.description) === d && (kind === "income" ? t.kind === "income" : t.kind === "expense"));
  if (prev?.category_id && categories.some((c) => c.id === prev.category_id)) return prev.category_id;
  const padded = ` ${d} `;
  for (const [catName, words] of Object.entries(KEYWORDS)) {
    if (words.some((w) => padded.includes(` ${w.trim()} `) || padded.includes(` ${w.trim()}`))) {
      const cat = categories.find((c) => c.kind === kind && norm(c.name) === norm(catName));
      if (cat) return cat.id;
    }
  }
  return null;
}
