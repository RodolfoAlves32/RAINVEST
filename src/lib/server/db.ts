import fs from "node:fs";
import path from "node:path";

/**
 * Camada de acesso ao PostgreSQL.
 * - Com DATABASE_URL: usa `pg` (PostgreSQL local, Supabase, Neon, RDS...).
 * - Sem DATABASE_URL: usa PGlite (PostgreSQL compilado para WASM) persistido em ./data/pglite.
 * Ambos expõem a mesma interface: query() e tx() — operações financeiras com vários
 * registros sempre rodam dentro de tx() (BEGIN/COMMIT com ROLLBACK em caso de erro).
 */

export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface Db extends Queryable {
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const INT8 = 20, NUMERIC = 1700, DATE = 1082, TIMESTAMPTZ = 1184, TIMESTAMP = 1114;

async function createPgDb(url: string): Promise<Db> {
  const pg = (await import("pg")).default;
  pg.types.setTypeParser(INT8, (v: string) => Number(v));
  pg.types.setTypeParser(NUMERIC, (v: string) => Number(v));
  pg.types.setTypeParser(DATE, (v: string) => v);
  pg.types.setTypeParser(TIMESTAMPTZ, (v: string) => new Date(v).toISOString());
  const parsed = new URL(url);
  const sslmode = parsed.searchParams.get("sslmode");
  const needsSsl = (sslmode !== null && sslmode !== "disable") || /supabase\.(co|com)|neon\.tech/.test(parsed.hostname);
  // parâmetros ssl* na URL sobrescreveriam a configuração abaixo no driver pg
  for (const k of ["sslmode", "sslcert", "sslkey", "sslrootcert"]) parsed.searchParams.delete(k);
  const pool = new pg.Pool({
    connectionString: parsed.toString(),
    max: process.env.VERCEL ? 3 : 10, // serverless: poucas conexões por instância (use o pooler do provedor)
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  });
  return {
    query: (sql, params) => pool.query(sql, params as unknown[]) as never,
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn({ query: (sql, params) => client.query(sql, params as unknown[]) as never });
        await client.query("COMMIT");
        return result;
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");
/** Converte os tipos devolvidos pelo PGlite para o mesmo formato usado com `pg`. */
function normalizeRows(rows: Record<string, unknown>[], fields: { name: string; dataTypeID: number }[]) {
  const conv = fields.filter((f) => [INT8, NUMERIC, DATE, TIMESTAMPTZ, TIMESTAMP].includes(f.dataTypeID));
  if (!conv.length) return rows;
  for (const r of rows) {
    for (const f of conv) {
      const v = r[f.name];
      if (v === null || v === undefined) continue;
      if (f.dataTypeID === INT8 || f.dataTypeID === NUMERIC) r[f.name] = Number(v);
      else if (f.dataTypeID === DATE) r[f.name] = v instanceof Date ? `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}` : String(v).slice(0, 10);
      else r[f.name] = v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString();
    }
  }
  return rows;
}

async function createPgliteDb(dir: string | undefined): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) fs.mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir);
  await db.waitReady;
  // PGlite é uma conexão única: serializamos as transações para evitar intercalação.
  let chain: Promise<unknown> = Promise.resolve();
  type RawQ = { query: (s: string, p?: unknown[]) => Promise<{ rows: unknown[]; fields: { name: string; dataTypeID: number }[] }> };
  const run = async (q: RawQ, sql: string, params?: unknown[]) => {
    const res = await q.query(sql, params);
    return { rows: normalizeRows(res.rows as Record<string, unknown>[], res.fields) };
  };
  const wrap = (q: RawQ): Queryable => ({ query: (sql, params) => run(q, sql, params) as never });
  return {
    query: (sql, params) => run(db as unknown as RawQ, sql, params) as never,
    tx<T>(fn: (q: Queryable) => Promise<T>) {
      const p = chain.then(() => db.transaction((t) => fn(wrap(t as unknown as RawQ))));
      chain = p.catch(() => undefined);
      return p as Promise<T>;
    },
    close: () => db.close(),
  };
}

export async function runMigrations(db: Db) {
  try {
    await db.query(`CREATE TABLE IF NOT EXISTS _migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  } catch (e) {
    // outra instância criou a tabela ao mesmo tempo (cold starts simultâneos em serverless)
    if (!["23505", "42P07"].includes((e as { code?: string }).code ?? "")) throw e;
  }
  const dir = path.join(process.cwd(), "db", "migrations");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const { rows } = await db.query<{ name: string }>(`SELECT name FROM _migrations`);
  const applied = new Set(rows.map((r) => r.name));
  for (const f of files) {
    if (applied.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    await db.tx(async (q) => {
      // trava global: só uma instância aplica migrações por vez; as demais esperam e pulam o que já foi aplicado
      await q.query(`SELECT pg_advisory_xact_lock(727401)`);
      const done = await q.query(`SELECT 1 FROM _migrations WHERE name = $1`, [f]);
      if (done.rows.length) return;
      for (const stmt of splitSql(sql)) await q.query(stmt);
      await q.query(`INSERT INTO _migrations(name) VALUES ($1)`, [f]);
    });
  }
}

/** Divide um script SQL em instruções (sem suporte a funções com $$ — não usadas nas migrações). */
export function splitSql(sql: string): string[] {
  return sql
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n")
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

type G = typeof globalThis & { __raDb?: Promise<Db> };
const g = globalThis as G;

export function getDb(): Promise<Db> {
  if (!g.__raDb) {
    g.__raDb = (async () => {
      const url = process.env.DATABASE_URL;
      const db = url ? await createPgDb(url) : await createPgliteDb(process.env.PGLITE_DIR === "memory" ? undefined : path.resolve(/*turbopackIgnore: true*/ process.env.PGLITE_DIR ?? "data/pglite"));
      await runMigrations(db);
      return db;
    })();
    g.__raDb.catch(() => { g.__raDb = undefined; });
  }
  return g.__raDb;
}

/** Usado nos testes: cria um banco isolado em memória. */
export async function createTestDb(): Promise<Db> {
  const db = await createPgliteDb(undefined);
  await runMigrations(db);
  return db;
}
