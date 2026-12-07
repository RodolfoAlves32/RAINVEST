import { route, readJson, ApiError, rateLimit, clientIp } from "@/lib/server/http";
import { getDb } from "@/lib/server/db";
import { verifyPassword, createSession, hashPassword } from "@/lib/server/auth";
import { loginSchema } from "@/lib/validation/schemas";

let dummyHash: Promise<string> | null = null;

export const POST = route(async (req) => {
  const v = loginSchema.parse(await readJson(req));
  rateLimit(`login:${clientIp(req)}:${v.email}`, 8, 15 * 60_000);
  const db = await getDb();
  const { rows } = await db.query<{ id: string; password_hash: string }>(`SELECT id, password_hash FROM users WHERE email = $1`, [v.email]);
  // compara com um hash fictício quando o usuário não existe, para não revelar e-mails cadastrados pelo tempo de resposta
  dummyHash ??= hashPassword("senha-inexistente-0");
  const ok = await verifyPassword(v.password, rows[0]?.password_hash ?? (await dummyHash));
  if (!rows[0] || !ok) throw new ApiError(401, "E-mail ou senha incorretos");
  await createSession(rows[0].id, req.headers.get("user-agent"));
  return { ok: true };
});
