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
  const needsSsl = /sslmode=require|supabase\.co|neon\.tech/.test(url);
  const pool = new pg.Pool({ connectionString: url, max: 10, ssl: needsSsl ? { rejectUnauthorized: false } : undefined });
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

async function createPgliteDb(dir: string | undefined): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) fs.mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir, {
    parsers: {
      [INT8]: (v: string) => Number(v),
      [NUMERIC]: (v: string) => Number(v),
      [DATE]: (v: string) => v,
      [TIMESTAMPTZ]: (v: string) => new Date(v).toISOString(),
      [TIMESTAMP]: (v: string) => new Date(v).toISOString(),
    },
  });
  await db.waitReady;
  // PGlite é uma conexão única: serializamos as transações para evitar intercalação.
  let chain: Promise<unknown> = Promise.resolve();
  const wrap = (q: { query: (s: string, p?: unknown[]) => Promise<{ rows: unknown[] }> }): Queryable => ({
    query: (sql, params) => q.query(sql, params) as never,
  });
  return {
    query: (sql, params) => db.query(sql, params) as never,
    tx<T>(fn: (q: Queryable) => Promise<T>) {
      const run = chain.then(() => db.transaction((t) => fn(wrap(t))));
      chain = run.catch(() => undefined);
      return run as Promise<T>;
    },
    close: () => db.close(),
  };
}

export async function runMigrations(db: Db) {
  await db.query(`CREATE TABLE IF NOT EXISTS _migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const dir = path.join(process.cwd(), "db", "migrations");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const { rows } = await db.query<{ name: string }>(`SELECT name FROM _migrations`);
  const applied = new Set(rows.map((r) => r.name));
  for (const f of files) {
    if (applied.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), "utf8");
    await db.tx(async (q) => {
      // executa o arquivo inteiro (várias instruções)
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
      const db = url ? await createPgDb(url) : await createPgliteDb(process.env.PGLITE_DIR === "memory" ? undefined : path.join(process.cwd(), process.env.PGLITE_DIR ?? "data/pglite"));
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
