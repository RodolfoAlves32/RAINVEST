import { route, ApiError } from "@/lib/server/http";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { getOwned } from "@/lib/server/services";

const MAX = 5 * 1024 * 1024;
const ALLOWED = ["application/pdf", "image/png", "image/jpeg", "image/webp", "image/heic", "text/plain"];

export const GET = route(async (req) => {
  const user = await requireUser();
  const tx = new URL(req.url).searchParams.get("transaction_id");
  if (!tx) throw new ApiError(400, "Informe o lançamento");
  const db = await getDb();
  const { rows } = await db.query(`SELECT id, filename, mime, size, created_at FROM attachments WHERE user_id = $1 AND transaction_id = $2 ORDER BY created_at`, [user.id, tx]);
  return rows;
});

export const POST = route(async (req) => {
  const user = await requireUser();
  const form = await req.formData();
  const file = form.get("file");
  const txId = String(form.get("transaction_id") ?? "");
  if (!(file instanceof File)) throw new ApiError(422, "Selecione um arquivo");
  if (file.size > MAX) throw new ApiError(422, "Arquivo maior que 5 MB");
  if (!ALLOWED.includes(file.type)) throw new ApiError(422, "Formato não permitido (use PDF, imagem ou texto)");
  const db = await getDb();
  await getOwned(db, "transactions", user.id, txId);
  const buf = Buffer.from(await file.arrayBuffer());
  const { rows } = await db.query(`INSERT INTO attachments(user_id, transaction_id, filename, mime, size, data) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id, filename, mime, size, created_at`, [user.id, txId, file.name.slice(0, 200), file.type, file.size, buf]);
  return rows[0];
});
