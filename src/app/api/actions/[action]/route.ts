import { z } from "zod";
import { route, readJson, ApiError } from "@/lib/server/http";
import { getDb } from "@/lib/server/db";
import { requireUser, verifyPassword, hashPassword, mergeSettings, destroySession } from "@/lib/server/auth";
import * as svc from "@/lib/server/services";
import { settingsSchema, changePasswordSchema, deleteAccountSchema } from "@/lib/validation/schemas";

const idSchema = z.object({ id: z.string().uuid() });
const notifSchema = z.object({ keys: z.array(z.string().max(200)).max(500), state: z.enum(["read", "dismissed"]) });

export const POST = route<{ action: string }>(async (req, { action }) => {
  const user = await requireUser();
  const db = await getDb();
  const body = await readJson(req);
  switch (action) {
    case "pay": return svc.payTransaction(db, user.id, body);
    case "unpay": return svc.unpayTransaction(db, user.id, idSchema.parse(body).id);
    case "pay-invoice": return svc.payInvoice(db, user.id, body);
    case "refund": return svc.refundPurchase(db, user.id, body);
    case "anticipate": return svc.anticipateInstallments(db, user.id, body);
    case "debt-anticipate": return svc.anticipateDebt(db, user.id, body);
    case "run-recurrences": return { created: await db.tx((q) => svc.materializeRecurrences(q, user.id)) };
    case "import": return svc.commitImport(db, user.id, body as svc.ImportCommit);
    case "undo-import": return svc.undoImport(db, user.id, idSchema.parse(body).id);
    case "restore": return svc.restoreBackup(db, user.id, body as Record<string, unknown>);
    case "notifications": {
      const v = notifSchema.parse(body);
      await db.tx(async (q) => {
        for (const k of v.keys) await q.query(`INSERT INTO notification_states(user_id, key, state) VALUES ($1,$2,$3) ON CONFLICT (user_id, key) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`, [user.id, k, v.state]);
      });
      return { ok: true };
    }
    case "settings": {
      const v = settingsSchema.parse(body);
      const { name, ...rest } = v;
      const settings = mergeSettings({ ...user.settings, ...rest, notifications: { ...user.settings.notifications, ...(rest.notifications ?? {}) } });
      await db.query(`UPDATE users SET settings = $2, name = COALESCE($3, name), updated_at = now() WHERE id = $1`, [user.id, JSON.stringify(settings), name ?? null]);
      return { ok: true, settings };
    }
    case "change-password": {
      const v = changePasswordSchema.parse(body);
      const { rows } = await db.query<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id = $1`, [user.id]);
      if (!(await verifyPassword(v.current, rows[0].password_hash))) throw new ApiError(422, "Senha atual incorreta", { current: "Senha incorreta" });
      await db.query(`UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1`, [user.id, await hashPassword(v.password)]);
      return { ok: true };
    }
    case "delete-account": {
      const v = deleteAccountSchema.parse(body);
      const { rows } = await db.query<{ password_hash: string }>(`SELECT password_hash FROM users WHERE id = $1`, [user.id]);
      if (!(await verifyPassword(v.password, rows[0].password_hash))) throw new ApiError(422, "Senha incorreta", { password: "Senha incorreta" });
      await destroySession();
      await db.query(`DELETE FROM users WHERE id = $1`, [user.id]); // ON DELETE CASCADE remove todos os dados
      return { ok: true };
    }
    default:
      throw new ApiError(404, "Ação inexistente");
  }
});
