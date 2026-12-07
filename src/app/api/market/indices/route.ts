import { route, ApiError } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";

/**
 * Índices de referência a partir do SGS/Banco Central (fonte pública oficial):
 * CDI diário (série 12) e IPCA mensal (série 433). O Ibovespa só é consultado se
 * BRAPI_TOKEN estiver configurado no servidor. Nada é inventado: se a fonte falhar,
 * a resposta informa indisponibilidade.
 */
const cache = new Map<string, { at: number; data: unknown }>();

async function sgs(series: number, from: string, to: string) {
  const key = `${series}:${from}:${to}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return hit.data as { data: string; valor: string }[];
  const br = (d: string) => d.split("-").reverse().join("/");
  const res = await fetch(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${series}/dados?formato=json&dataInicial=${br(from)}&dataFinal=${br(to)}`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`SGS ${series}: ${res.status}`);
  const data = (await res.json()) as { data: string; valor: string }[];
  cache.set(key, { at: Date.now(), data });
  return data;
}

const accumulate = (values: number[]) => (values.reduce((f, v) => f * (1 + v / 100), 1) - 1) * 100;

export const GET = route(async (req) => {
  await requireUser();
  const url = new URL(req.url);
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new ApiError(400, "Período inválido");
  const out: Record<string, { available: boolean; value?: number; source: string; error?: string }> = {};
  try {
    const cdi = await sgs(12, from, to);
    out.cdi = { available: true, value: accumulate(cdi.map((r) => Number(r.valor))), source: "Banco Central — SGS 12" };
  } catch (e) {
    out.cdi = { available: false, source: "Banco Central — SGS 12", error: String((e as Error).message) };
  }
  try {
    const ipca = await sgs(433, from, to);
    out.ipca = { available: true, value: accumulate(ipca.map((r) => Number(r.valor))), source: "Banco Central — SGS 433" };
  } catch (e) {
    out.ipca = { available: false, source: "Banco Central — SGS 433", error: String((e as Error).message) };
  }
  out.ibovespa = { available: false, source: process.env.BRAPI_TOKEN ? "brapi" : "Sem fonte configurada (defina BRAPI_TOKEN)" };
  if (process.env.BRAPI_TOKEN) {
    try {
      const res = await fetch(`https://brapi.dev/api/quote/%5EBVSP?range=5y&interval=1mo`, { headers: { Authorization: `Bearer ${process.env.BRAPI_TOKEN}` }, signal: AbortSignal.timeout(10000) });
      const json = (await res.json()) as { results?: { historicalDataPrice?: { date: number; close: number }[] }[] };
      const hist = json.results?.[0]?.historicalDataPrice ?? [];
      const f = new Date(from).getTime() / 1000, t = new Date(to).getTime() / 1000;
      const inRange = hist.filter((h) => h.date >= f && h.date <= t + 86400 * 31).sort((a, b) => a.date - b.date);
      if (inRange.length >= 2) out.ibovespa = { available: true, value: (inRange[inRange.length - 1].close / inRange[0].close - 1) * 100, source: "brapi (^BVSP)" };
    } catch (e) {
      out.ibovespa = { available: false, source: "brapi", error: String((e as Error).message) };
    }
  }
  return out;
});
