import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string>) {
    super(message);
  }
}

export function zodFields(e: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of e.issues) {
    const k = i.path.join(".") || "_";
    if (!out[k]) out[k] = i.message;
  }
  return out;
}

/** Verifica a origem das requisições de escrita (proteção contra CSRF, além do cookie SameSite=Lax). */
function checkOrigin(req: NextRequest) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const origin = req.headers.get("origin");
  if (!origin) return; // requisições sem Origin (ex.: mesmo site em navegadores antigos, ferramentas) — cookie SameSite protege
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    if (new URL(origin).host !== host) throw new ApiError(403, "Origem não permitida");
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(403, "Origem inválida");
  }
}

type Ctx<P> = { params: Promise<P> };

export function route<P = Record<string, string>>(fn: (req: NextRequest, params: P) => Promise<unknown>) {
  return async (req: NextRequest, ctx: Ctx<P>) => {
    try {
      checkOrigin(req);
      const params = ctx?.params ? await ctx.params : ({} as P);
      const result = await fn(req, params);
      if (result instanceof Response) return result;
      return NextResponse.json(result ?? { ok: true });
    } catch (e) {
      if (e instanceof ZodError) return NextResponse.json({ error: "Verifique os campos destacados", fields: zodFields(e) }, { status: 422 });
      if (e instanceof ApiError) return NextResponse.json({ error: e.message, fields: e.fields }, { status: e.status });
      const pgCode = (e as { code?: string })?.code;
      if (pgCode === "23505") return NextResponse.json({ error: "Registro duplicado" }, { status: 409 });
      if (pgCode === "23514" || pgCode === "23503") return NextResponse.json({ error: "Dados inconsistentes para esta operação" }, { status: 422 });
      console.error("[api]", e);
      return NextResponse.json({ error: "Erro interno. Tente novamente." }, { status: 500 });
    }
  };
}

export async function readJson(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ApiError(400, "Corpo da requisição inválido");
  }
}

/** Limitador simples em memória (por instância) para login e recuperação de senha. */
const hits = new Map<string, number[]>();
export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) throw new ApiError(429, "Muitas tentativas. Aguarde alguns minutos e tente novamente.");
  list.push(now);
  hits.set(key, list);
}

export function clientIp(req: NextRequest) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? req.headers.get("x-real-ip") ?? "local";
}
