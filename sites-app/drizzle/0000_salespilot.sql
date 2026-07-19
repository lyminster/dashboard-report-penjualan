PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS stores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS imports (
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
);

CREATE TABLE IF NOT EXISTS product_mappings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL,
  product_id TEXT NOT NULL,
  product_name TEXT,
  sku TEXT,
  cost_price REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(store_id, product_id),
  FOREIGN KEY(store_id) REFERENCES stores(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS product_sales (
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
);

CREATE TABLE IF NOT EXISTS ad_stats (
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
);

CREATE TABLE IF NOT EXISTS order_status_stats (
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
);

CREATE TABLE IF NOT EXISTS raw_rows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  store_id INTEGER NOT NULL,
  marketplace TEXT NOT NULL DEFAULT 'shopee',
  period TEXT NOT NULL,
  kind TEXT NOT NULL,
  row_json TEXT NOT NULL,
  FOREIGN KEY(store_id) REFERENCES stores(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS marketplace_summaries (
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
);

CREATE INDEX IF NOT EXISTS idx_product_sales_report
  ON product_sales(store_id, marketplace, period);
CREATE INDEX IF NOT EXISTS idx_imports_report
  ON imports(store_id, marketplace, period);
CREATE INDEX IF NOT EXISTS idx_status_report
  ON order_status_stats(store_id, marketplace, period);
CREATE INDEX IF NOT EXISTS idx_raw_rows_period
  ON raw_rows(store_id, marketplace, period);
