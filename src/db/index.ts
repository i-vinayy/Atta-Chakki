import fs from "fs";
import path from "path";
import postgres from "postgres";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import * as schema from "./schema";
import { migrateLegacyAttaTablesOnce, runSchemaBootstrap } from "./bootstrap";

const globalForDb = globalThis as unknown as {
  __attaDbPromise?: Promise<ReturnType<typeof drizzlePostgres<typeof schema>>>;
};

async function createDb() {
  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (databaseUrl) {
    const client = postgres(databaseUrl, {
      max: 5,
      idle_timeout: 20,
      connect_timeout: 15,
    });
    const db = drizzlePostgres(client, { schema });
    // Ensure tables exist idempotently on first boot (safe for fresh Neon/Supabase DBs)
    await runSchemaBootstrap(async (sql) => {
      await client.unsafe(sql);
    });
    await migrateLegacyAttaTablesOnce(db as any);
    return db;
  }

  // Zero-config local PostgreSQL fallback via PGlite for local dev
  const dataDir = path.join(process.cwd(), ".data", "pglite");
  fs.mkdirSync(dataDir, { recursive: true });
  const { PGlite } = await import("@electric-sql/pglite");
  const pglite = new PGlite(dataDir);
  await pglite.waitReady;
  const db = drizzlePglite(pglite, { schema }) as unknown as ReturnType<
    typeof drizzlePostgres<typeof schema>
  >;

  await runSchemaBootstrap(async (sql) => {
    await pglite.exec(sql);
  });
  await migrateLegacyAttaTablesOnce(db as any);

  return db;
}

export async function getDb() {
  if (!globalForDb.__attaDbPromise) {
    globalForDb.__attaDbPromise = createDb().catch((err) => {
      globalForDb.__attaDbPromise = undefined;
      throw err;
    });
  }
  return globalForDb.__attaDbPromise;
}

export * from "./schema";

