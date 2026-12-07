import { route, readJson, ApiError, rateLimit, clientIp } from "@/lib/server/http";
import { getDb } from "@/lib/server/db";
import { hashPassword, createSession, seedUser, defaultSettings } from "@/lib/server/auth";
import { registerSchema } from "@/lib/validation/schemas";

export const POST = route(async (req) => {
  rateLimit(`register:${clientIp(req)}`, 10, 60 * 60_000);
  const v = registerSchema.parse(await readJson(req));
  const db = await getDb();
  const hash = await hashPassword(v.password);
  const user = await db.tx(async (q) => {
    const exists = await q.query(`SELECT 1 FROM users WHERE email = $1`, [v.email]);
    if (exists.rows.length) throw new ApiError(409, "Já existe uma conta com este e-mail", { email: "E-mail já cadastrado" });
    const { rows } = await q.query<{ id: string }>(`INSERT INTO users(email, name, password_hash, settings) VALUES ($1,$2,$3,$4) RETURNING id`, [v.email, v.name, hash, JSON.stringify(defaultSettings())]);
    await seedUser(q, rows[0].id);
    return rows[0];
  });
  await createSession(user.id, req.headers.get("user-agent"));
  return { ok: true };
});
