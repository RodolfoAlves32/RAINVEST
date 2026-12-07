import { NextResponse } from "next/server";
import { route, ApiError } from "@/lib/server/http";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";

export const GET = route<{ id: string }>(async (_req, { id }) => {
  const user = await requireUser();
  const db = await getDb();
  const { rows } = await db.query<{ filename: string; mime: string; data: Uint8Array }>(`SELECT filename, mime, data FROM attachments WHERE id = $1 AND user_id = $2`, [id, user.id]);
  if (!rows[0]) throw new ApiError(404, "Anexo não encontrado");
  return new NextResponse(Buffer.from(rows[0].data), {
    headers: { "Content-Type": rows[0].mime, "Content-Disposition": `inline; filename="${encodeURIComponent(rows[0].filename)}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
});

export const DELETE = route<{ id: string }>(async (_req, { id }) => {
  const user = await requireUser();
  const db = await getDb();
  await db.query(`DELETE FROM attachments WHERE id = $1 AND user_id = $2`, [id, user.id]);
  return { ok: true };
});
