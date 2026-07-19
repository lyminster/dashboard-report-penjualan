import fs from "node:fs";
import path from "node:path";

const isPostgres = Boolean(process.env.DATABASE_URL?.startsWith("postgres"));
const dataDir = path.join(process.cwd(), "server", "data");

let sqlite;
let pool;

if (isPostgres) {
  const { default: pg } = await import("pg");
  pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL.includes("localhost") ? false : { rejectUnauthorized: false },
    max: Number(process.env.PG_POOL_MAX ?? 3),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: true,
  });
} else {
  const { default: Database } = await import("better-sqlite3");
  fs.mkdirSync(dataDir, { recursive: true });
  sqlite = new Database(path.join(dataDir, "salespilot.sqlite"));
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
}

const statements = [
  `CREATE TABLE IF NOT EXISTS stores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS imports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL,
    marketplace TEXT NOT NULL DEFAULT 'shopee',
    period TEXT NOT NULL,
    kind TEXT NOT NULL,
    filename TEXT NOT NULL,
    row_count INTEGER NOT NULL DEFAULT 0,
    uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(store_id, period, kind),
    FOREIGN KEY(store_id) REFERENCES stores(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS product_mappings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL,
    product_id TEXT NOT NULL,
    product_name TEXT,
    sku TEXT,
    cost_price REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(store_id, product_id),
    FOREIGN KEY(store_id) REFERENCES stores(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS product_sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL,
    marketplace TEXT NOT NULL DEFAULT 'shopee',
    period TEXT NOT NULL,
    product_id TEXT NOT NULL,
    seller_sku TEXT,
    product_name TEXT,
    quantity INTEGER NOT NULL DEFAULT 0,
    gross_sales REAL NOT NULL DEFAULT 0,
    income_received REAL NOT NULL DEFAULT 0,
    fees REAL NOT NULL DEFAULT 0,
    raw_json TEXT,
    FOREIGN KEY(store_id) REFERENCES stores(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS ad_stats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL,
    marketplace TEXT NOT NULL DEFAULT 'shopee',
    period TEXT NOT NULL,
    product_id TEXT NOT NULL,
    product_name TEXT,
    ad_spend REAL NOT NULL DEFAULT 0,
    impressions INTEGER NOT NULL DEFAULT 0,
    clicks INTEGER NOT NULL DEFAULT 0,
    orders INTEGER NOT NULL DEFAULT 0,
    ad_sales REAL NOT NULL DEFAULT 0,
    raw_json TEXT,
    FOREIGN KEY(store_id) REFERENCES stores(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS order_status_stats (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL,
    marketplace TEXT NOT NULL DEFAULT 'shopee',
    period TEXT NOT NULL,
    status TEXT NOT NULL,
    gross_sales REAL NOT NULL DEFAULT 0,
    total_orders REAL NOT NULL DEFAULT 0,
    canceled_orders REAL NOT NULL DEFAULT 0,
    returned_orders REAL NOT NULL DEFAULT 0,
    buyers REAL NOT NULL DEFAULT 0,
    visitors REAL NOT NULL DEFAULT 0,
    raw_json TEXT,
    UNIQUE(store_id, period, status),
    FOREIGN KEY(store_id) REFERENCES stores(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS raw_rows (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL,
    marketplace TEXT NOT NULL DEFAULT 'shopee',
    period TEXT NOT NULL,
    kind TEXT NOT NULL,
    row_json TEXT NOT NULL,
    FOREIGN KEY(store_id) REFERENCES stores(id) ON DELETE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS marketplace_summaries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL,
    marketplace TEXT NOT NULL,
    period TEXT NOT NULL,
    gross_sales REAL NOT NULL DEFAULT 0,
    income_received REAL NOT NULL DEFAULT 0,
    fees REAL NOT NULL DEFAULT 0,
    income_orders INTEGER NOT NULL DEFAULT 0,
    matched_orders INTEGER NOT NULL DEFAULT 0,
    unmatched_orders INTEGER NOT NULL DEFAULT 0,
    unmatched_income REAL NOT NULL DEFAULT 0,
    total_orders INTEGER NOT NULL DEFAULT 0,
    completed_orders INTEGER NOT NULL DEFAULT 0,
    canceled_orders INTEGER NOT NULL DEFAULT 0,
    returned_units INTEGER NOT NULL DEFAULT 0,
    fee_breakdown_json TEXT,
    UNIQUE(store_id, marketplace, period),
    FOREIGN KEY(store_id) REFERENCES stores(id) ON DELETE CASCADE
  )`,
];

const requiredColumns = [
  ["imports", "marketplace", "TEXT NOT NULL DEFAULT 'shopee'"],
  ["product_sales", "marketplace", "TEXT NOT NULL DEFAULT 'shopee'"],
  ["product_sales", "seller_sku", "TEXT"],
  ["ad_stats", "marketplace", "TEXT NOT NULL DEFAULT 'shopee'"],
  ["order_status_stats", "marketplace", "TEXT NOT NULL DEFAULT 'shopee'"],
  ["raw_rows", "marketplace", "TEXT NOT NULL DEFAULT 'shopee'"],
];

const indexStatements = [
  `CREATE INDEX IF NOT EXISTS idx_product_sales_report
    ON product_sales(store_id, marketplace, period)`,
  `CREATE INDEX IF NOT EXISTS idx_imports_report
    ON imports(store_id, marketplace, period)`,
  `CREATE INDEX IF NOT EXISTS idx_status_report
    ON order_status_stats(store_id, marketplace, period)`,
  `CREATE INDEX IF NOT EXISTS idx_raw_rows_period
    ON raw_rows(store_id, marketplace, period)`,
];

function toPgDDL(sql) {
  return sql
    .replaceAll("INTEGER PRIMARY KEY AUTOINCREMENT", "SERIAL PRIMARY KEY")
    .replaceAll("TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP", "TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP")
    .replaceAll("TEXT DEFAULT CURRENT_TIMESTAMP", "TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP");
}

function convertPlaceholders(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

export async function migrate() {
  if (isPostgres) {
    for (const sql of statements) {
      await pool.query(toPgDDL(sql));
    }
    for (const [table, column, definition] of requiredColumns) {
      await pool.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS ${column} ${definition}`);
    }
    for (const sql of indexStatements) await pool.query(sql);
    return;
  }
  for (const sql of statements) sqlite.exec(sql);
  for (const [table, column, definition] of requiredColumns) {
    const columns = sqlite.prepare(`PRAGMA table_info(${table})`).all();
    if (!columns.some((item) => item.name === column)) {
      sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  }
  for (const sql of indexStatements) sqlite.exec(sql);
}

export async function all(sql, params = []) {
  if (isPostgres) {
    const result = await pool.query(convertPlaceholders(sql), params);
    return result.rows;
  }
  return sqlite.prepare(sql).all(params);
}

export async function get(sql, params = []) {
  if (isPostgres) {
    const result = await pool.query(convertPlaceholders(sql), params);
    return result.rows[0] ?? null;
  }
  return sqlite.prepare(sql).get(params) ?? null;
}

export async function run(sql, params = []) {
  if (isPostgres) {
    const result = await pool.query(convertPlaceholders(sql), params);
    return { changes: result.rowCount, lastInsertRowid: result.rows?.[0]?.id };
  }
  const result = sqlite.prepare(sql).run(params);
  return { changes: result.changes, lastInsertRowid: result.lastInsertRowid };
}

export async function transaction(callback) {
  if (isPostgres) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const tx = {
        all: async (sql, params = []) => (await client.query(convertPlaceholders(sql), params)).rows,
        get: async (sql, params = []) => (await client.query(convertPlaceholders(sql), params)).rows[0] ?? null,
        run: async (sql, params = []) => {
          const result = await client.query(convertPlaceholders(sql), params);
          return { changes: result.rowCount, lastInsertRowid: result.rows?.[0]?.id };
        },
      };
      const value = await callback(tx);
      await client.query("COMMIT");
      return value;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  const tx = {
    all: (sql, params = []) => sqlite.prepare(sql).all(params),
    get: (sql, params = []) => sqlite.prepare(sql).get(params) ?? null,
    run: (sql, params = []) => {
      const result = sqlite.prepare(sql).run(params);
      return { changes: result.changes, lastInsertRowid: result.lastInsertRowid };
    },
  };

  sqlite.exec("BEGIN");
  try {
    const value = await callback(tx);
    sqlite.exec("COMMIT");
    return value;
  } catch (error) {
    sqlite.exec("ROLLBACK");
    throw error;
  }
}

export const dbKind = isPostgres ? "postgres" : "sqlite";
