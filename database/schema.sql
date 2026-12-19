CREATE TABLE IF NOT EXISTS stores (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS imports (
  id SERIAL PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  marketplace TEXT NOT NULL DEFAULT 'shopee',
  period TEXT NOT NULL,
  kind TEXT NOT NULL,
  filename TEXT NOT NULL,
  row_count INTEGER NOT NULL DEFAULT 0,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(store_id, period, kind)
);

CREATE TABLE IF NOT EXISTS product_mappings (
  id SERIAL PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  product_name TEXT,
  sku TEXT,
  cost_price DOUBLE PRECISION NOT NULL DEFAULT 0,
  wholesale_price DOUBLE PRECISION NOT NULL DEFAULT 0,
  image_base64 TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(store_id, product_id)
);

ALTER TABLE product_mappings
  ADD COLUMN IF NOT EXISTS wholesale_price DOUBLE PRECISION NOT NULL DEFAULT 0;

ALTER TABLE product_mappings
  ADD COLUMN IF NOT EXISTS image_base64 TEXT;

CREATE TABLE IF NOT EXISTS product_sales (
  id SERIAL PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  marketplace TEXT NOT NULL DEFAULT 'shopee',
  period TEXT NOT NULL,
  product_id TEXT NOT NULL,
  seller_sku TEXT,
  product_name TEXT,
  quantity INTEGER NOT NULL DEFAULT 0,
  gross_sales DOUBLE PRECISION NOT NULL DEFAULT 0,
  income_received DOUBLE PRECISION NOT NULL DEFAULT 0,
  fees DOUBLE PRECISION NOT NULL DEFAULT 0,
  raw_json TEXT
);

CREATE TABLE IF NOT EXISTS ad_stats (
  id SERIAL PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  marketplace TEXT NOT NULL DEFAULT 'shopee',
  period TEXT NOT NULL,
  product_id TEXT NOT NULL,
  product_name TEXT,
  ad_spend DOUBLE PRECISION NOT NULL DEFAULT 0,
  impressions INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  orders INTEGER NOT NULL DEFAULT 0,
  ad_sales DOUBLE PRECISION NOT NULL DEFAULT 0,
  raw_json TEXT
);

CREATE TABLE IF NOT EXISTS order_status_stats (
  id SERIAL PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  marketplace TEXT NOT NULL DEFAULT 'shopee',
  period TEXT NOT NULL,
  status TEXT NOT NULL,
  gross_sales DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_orders DOUBLE PRECISION NOT NULL DEFAULT 0,
  canceled_orders DOUBLE PRECISION NOT NULL DEFAULT 0,
  returned_orders DOUBLE PRECISION NOT NULL DEFAULT 0,
  buyers DOUBLE PRECISION NOT NULL DEFAULT 0,
  visitors DOUBLE PRECISION NOT NULL DEFAULT 0,
  raw_json TEXT,
  UNIQUE(store_id, period, status)
);

CREATE TABLE IF NOT EXISTS raw_rows (
  id SERIAL PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  marketplace TEXT NOT NULL DEFAULT 'shopee',
  period TEXT NOT NULL,
  kind TEXT NOT NULL,
  row_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS marketplace_summaries (
  id SERIAL PRIMARY KEY,
  store_id INTEGER NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  marketplace TEXT NOT NULL,
  period TEXT NOT NULL,
  gross_sales DOUBLE PRECISION NOT NULL DEFAULT 0,
  income_received DOUBLE PRECISION NOT NULL DEFAULT 0,
  fees DOUBLE PRECISION NOT NULL DEFAULT 0,
  income_orders INTEGER NOT NULL DEFAULT 0,
  matched_orders INTEGER NOT NULL DEFAULT 0,
  unmatched_orders INTEGER NOT NULL DEFAULT 0,
  unmatched_income DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_orders INTEGER NOT NULL DEFAULT 0,
  completed_orders INTEGER NOT NULL DEFAULT 0,
  canceled_orders INTEGER NOT NULL DEFAULT 0,
  returned_units INTEGER NOT NULL DEFAULT 0,
  fee_breakdown_json TEXT,
  UNIQUE(store_id, marketplace, period)
);

CREATE INDEX IF NOT EXISTS idx_product_sales_report
  ON product_sales(store_id, marketplace, period);
CREATE INDEX IF NOT EXISTS idx_imports_report
  ON imports(store_id, marketplace, period);
CREATE INDEX IF NOT EXISTS idx_status_report
  ON order_status_stats(store_id, marketplace, period);
CREATE INDEX IF NOT EXISTS idx_raw_rows_period
  ON raw_rows(store_id, marketplace, period);
