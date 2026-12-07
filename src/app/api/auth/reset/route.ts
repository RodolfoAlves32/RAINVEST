import { route, readJson, ApiError, rateLimit, clientIp } from "@/lib/server/http";
import { getDb } from "@/lib/server/db";
import { hashPassword, sha256 } from "@/lib/server/auth";
import { resetSchema } from "@/lib/validation/schemas";

export const POST = route(async (req) => {
  rateLimit(`reset:${clientIp(req)}`, 10, 15 * 60_000);
  const v = resetSchema.parse(await readJson(req));
  const db = await getDb();
  const hash = await hashPassword(v.password);
  await db.tx(async (q) => {
    const { rows } = await q.query<{ user_id: string }>(`SELECT user_id FROM password_resets WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`, [sha256(v.token)]);
    if (!rows[0]) throw new ApiError(400, "Link inválido ou expirado. Solicite uma nova redefinição.");
    await q.query(`UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1`, [rows[0].user_id, hash]);
    await q.query(`UPDATE password_resets SET used_at = now() WHERE token_hash = $1`, [sha256(v.token)]);
    // encerra todas as sessões existentes
    await q.query(`DELETE FROM sessions WHERE user_id = $1`, [rows[0].user_id]);
  });
  return { ok: true };
});
