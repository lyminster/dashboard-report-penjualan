import fs from "node:fs/promises";
import pg from "pg";

const { Pool } = pg;
const connectionString = process.env.DATABASE_URL
  ?? "postgresql://packrec:packrec@localhost:5434/dashboard_report_penjualan";

const pool = new Pool({
  connectionString,
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  allowExitOnIdle: true,
});

let initialization;

function pgSql(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

const serialTables = [
  "stores",
  "imports",
  "product_mappings",
  "product_sales",
  "ad_stats",
  "order_status_stats",
  "raw_rows",
  "marketplace_summaries",
];

async function syncSerialSequences(client) {
  for (const table of serialTables) {
    await client.query(`
      SELECT setval(pg_get_serial_sequence('${table}', 'id'), MAX(id), true)
      FROM ${table}
      HAVING MAX(id) IS NOT NULL
        AND (
          MAX(id) > (SELECT last_value FROM ${table}_id_seq)
          OR (
            MAX(id) = (SELECT last_value FROM ${table}_id_seq)
            AND NOT (SELECT is_called FROM ${table}_id_seq)
          )
        )
    `);
  }
}

async function initialize() {
  const client = await pool.connect();
  try {
    const schemaUrl = new URL("./database/schema.sql", import.meta.url);
    await client.query(await fs.readFile(schemaUrl, "utf8"));

    const result = await client.query("SELECT COUNT(*)::int AS count FROM stores");
    const shouldSeed = process.env.LOCAL_SEED !== "false" && result.rows[0].count === 0;
    if (shouldSeed) {
      const seedUrl = new URL("./database/seed.sql", import.meta.url);
      const seed = await fs.readFile(seedUrl, "utf8");
      if (seed.trim()) {
        await client.query("BEGIN");
        try {
          await client.query(seed);
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
      }
    }

    // CSV/SQL restores can insert explicit IDs without advancing SERIAL sequences.
    await syncSerialSequences(client);
  } finally {
    client.release();
  }
}

export function ensureDatabase() {
  initialization ??= initialize().catch((error) => {
    initialization = undefined;
    throw error;
  });
  return initialization;
}

export async function all(sql, params = []) {
  await ensureDatabase();
  return (await pool.query(pgSql(sql), params)).rows;
}

export async function get(sql, params = []) {
  await ensureDatabase();
  return (await pool.query(pgSql(sql), params)).rows[0] ?? null;
}

export async function run(sql, params = []) {
  await ensureDatabase();
  const result = await pool.query(pgSql(sql), params);
  return { changes: result.rowCount };
}

export async function runBatch(entries) {
  await ensureDatabase();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const { sql, params = [] } of entries) {
      await client.query(pgSql(sql), params);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function closeDatabase() {
  await pool.end();
}
