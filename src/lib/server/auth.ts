import crypto from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { getDb, type Queryable } from "./db";
import { ApiError } from "./http";
import type { UserInfo, UserSettings } from "../types";
import { defaultNotificationPrefs } from "../finance/notifications";

const scrypt = promisify(crypto.scrypt) as (pw: string, salt: Buffer, keylen: number, opts: crypto.ScryptOptions) => Promise<Buffer>;

export const SESSION_COOKIE = "ra_session";
const SESSION_DAYS = 30;
const N = 16384, R = 8, P = 1, KEYLEN = 64;

/** Hash de senha com scrypt + sal aleatório. Formato: scrypt$N$r$p$salt$hash (base64). */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password.normalize("NFKC"), salt, KEYLEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, saltB64, hashB64] = stored.split("$");
  if (alg !== "scrypt") return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = await scrypt(password.normalize("NFKC"), Buffer.from(saltB64, "base64"), expected.length, { N: Number(n), r: Number(r), p: Number(p) });
  return crypto.timingSafeEqual(expected, actual);
}

export const sha256 = (v: string) => crypto.createHash("sha256").update(v).digest("hex");
export const randomToken = () => crypto.randomBytes(32).toString("base64url");

export function defaultSettings(): UserSettings {
  return { currency: "BRL", theme: "dark", emergencyMonths: 6, notifications: defaultNotificationPrefs() };
}

export function mergeSettings(s: Partial<UserSettings> | null | undefined): UserSettings {
  const d = defaultSettings();
  return { ...d, ...(s ?? {}), notifications: { ...d.notifications, ...(s?.notifications ?? {}) } };
}

export async function createSession(userId: string, userAgent: string | null) {
  const db = await getDb();
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db.query(`INSERT INTO sessions(id, user_id, expires_at, user_agent) VALUES ($1,$2,$3,$4)`, [sha256(token), userId, expires.toISOString(), userAgent?.slice(0, 300) ?? null]);
  // limpeza oportunista de sessões expiradas
  await db.query(`DELETE FROM sessions WHERE expires_at < now()`);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.query(`DELETE FROM sessions WHERE id = $1`, [sha256(token)]);
  }
  jar.delete(SESSION_COOKIE);
}

interface UserRow { id: string; email: string; name: string; settings: Partial<UserSettings>; created_at: string; expires_at: string }

export async function currentUser(): Promise<UserInfo | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const id = sha256(token);
  const { rows } = await db.query<UserRow>(
    `SELECT u.id, u.email, u.name, u.settings, u.created_at, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = $1 AND s.expires_at > now()`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  // renovação deslizante: estende a sessão quando faltam menos de 15 dias
  if (new Date(row.expires_at).getTime() - Date.now() < 15 * 86400_000) {
    const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
    await db.query(`UPDATE sessions SET expires_at = $2 WHERE id = $1`, [id, expires.toISOString()]);
    try {
      jar.set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", expires });
    } catch { /* em Server Components os cookies são somente leitura */ }
  }
  return { id: row.id, email: row.email, name: row.name, settings: mergeSettings(row.settings), created_at: row.created_at };
}

export async function requireUser(): Promise<UserInfo> {
  const u = await currentUser();
  if (!u) throw new ApiError(401, "Sessão expirada. Entre novamente.");
  return u;
}

export const DEFAULT_CATEGORIES = {
  income: [
    ["Salário", "#10b981", "briefcase"], ["Comissão", "#22c55e", "percent"], ["Freelance", "#14b8a6", "laptop"],
    ["Renda extra", "#06b6d4", "sparkles"], ["Dividendos", "#0ea5e9", "trending-up"], ["Rendimentos", "#3b82f6", "piggy-bank"],
    ["Reembolsos", "#8b5cf6", "rotate-ccw"], ["Vendas", "#a855f7", "shopping-bag"], ["Outros", "#64748b", "circle"],
  ],
  expense: [
    ["Moradia", "#f97316", "home"], ["Alimentação", "#f59e0b", "shopping-cart"], ["Transporte", "#eab308", "car"],
    ["Educação", "#84cc16", "graduation-cap"], ["Saúde", "#ef4444", "heart-pulse"], ["Lazer", "#ec4899", "party-popper"],
    ["Compras", "#d946ef", "shopping-bag"], ["Assinaturas", "#a855f7", "repeat"], ["Impostos", "#78716c", "landmark"],
    ["Internet", "#6366f1", "wifi"], ["Energia", "#facc15", "zap"], ["Água", "#38bdf8", "droplet"],
    ["Academia", "#22c55e", "dumbbell"], ["Restaurantes", "#fb7185", "utensils"], ["Viagens", "#2dd4bf", "plane"],
    ["Dívidas e financiamentos", "#dc2626", "file-minus"], ["Outros", "#64748b", "circle"],
  ],
} as const;

export async function seedUser(q: Queryable, userId: string) {
  for (const kind of ["income", "expense"] as const) {
    for (const [name, color, icon] of DEFAULT_CATEGORIES[kind]) {
      await q.query(`INSERT INTO categories(user_id, name, kind, color, icon, is_system) VALUES ($1,$2,$3,$4,$5,true) ON CONFLICT DO NOTHING`, [userId, name, kind, color, icon]);
    }
  }
}
