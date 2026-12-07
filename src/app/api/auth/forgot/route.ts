import { route, readJson, rateLimit, clientIp } from "@/lib/server/http";
import { getDb } from "@/lib/server/db";
import { randomToken, sha256 } from "@/lib/server/auth";
import { sendMail } from "@/lib/server/mailer";
import { forgotSchema } from "@/lib/validation/schemas";

export const POST = route(async (req) => {
  const v = forgotSchema.parse(await readJson(req));
  rateLimit(`forgot:${clientIp(req)}`, 5, 15 * 60_000);
  const db = await getDb();
  const { rows } = await db.query<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [v.email]);
  if (rows[0]) {
    const token = randomToken();
    await db.query(`DELETE FROM password_resets WHERE user_id = $1`, [rows[0].id]);
    await db.query(`INSERT INTO password_resets(token_hash, user_id, expires_at) VALUES ($1,$2, now() + interval '1 hour')`, [sha256(token), rows[0].id]);
    const base = process.env.APP_URL ?? new URL(req.url).origin;
    await sendMail(v.email, "RA Invest — redefinição de senha", `Para redefinir sua senha, acesse o link abaixo (válido por 1 hora):\n\n${base}/redefinir-senha?token=${token}\n\nSe você não solicitou, ignore este e-mail.`);
  }
  // resposta idêntica com ou sem cadastro, para não revelar e-mails existentes
  return { ok: true, message: "Se o e-mail estiver cadastrado, você receberá as instruções em instantes." };
});
