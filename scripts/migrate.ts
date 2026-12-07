// Aplica as migrações de db/migrations no banco configurado (DATABASE_URL ou PGlite local).
import { getDb } from "../src/lib/server/db";

(async () => {
  const db = await getDb(); // getDb executa runMigrations na inicialização
  const { rows } = await db.query<{ name: string }>("SELECT name FROM _migrations ORDER BY name");
  console.log(`Migrações aplicadas: ${rows.map((r) => r.name).join(", ") || "nenhuma"}`);
  await db.close();
})().catch((e) => { console.error(e); process.exit(1); });
