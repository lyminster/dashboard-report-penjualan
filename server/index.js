import "dotenv/config";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import multer from "multer";
import { all, dbKind, get, migrate, run, transaction } from "./db.js";
import { buildAnnualSummary, buildReport, periodFrom } from "./reporting.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const upload = multer({ dest: os.tmpdir(), limits: { fileSize: 30 * 1024 * 1024 } });
const port = Number(process.env.PORT ?? 3000);
let shopeeParserPromise;
let tiktokParserPromise;

app.use(cors());
app.use(express.json({ limit: "2mb" }));

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function asyncUploadRoute(handler) {
  return asyncRoute(async (req, res, next) => {
    try {
      return await handler(req, res, next);
    } finally {
      const files = Object.values(req.files ?? {}).flat();
      await Promise.allSettled(files.map((file) => file.path && fs.unlink(file.path)));
    }
  });
}

function loadShopeeParser() {
  shopeeParserPromise ??= import("./parser.js");
  return shopeeParserPromise;
}

function loadTikTokParser() {
  tiktokParserPromise ??= import("./tiktok-parser.js");
  return tiktokParserPromise;
}

function requireFile(files, name) {
  const file = files?.[name]?.[0];
  if (!file) throw new Error(`File ${name} wajib di-upload.`);
  return file;
}

function mergeProductMaps(groups) {
  const merged = new Map();
  for (const products of groups) {
    for (const item of products) {
      const productId = item.productId || "UNKNOWN";
      const current = merged.get(productId) ?? {
        productId,
        productName: item.productName,
        quantity: 0,
        grossSales: 0,
        incomeReceived: 0,
        fees: 0,
        adSpend: 0,
        impressions: 0,
        clicks: 0,
        orders: 0,
        adSales: 0,
      };
      current.productName = current.productName || item.productName;
      for (const key of ["quantity", "grossSales", "incomeReceived", "fees", "adSpend", "impressions", "clicks", "orders", "adSales"]) {
        current[key] += Number(item[key] ?? 0);
      }
      merged.set(productId, current);
    }
  }
  return [...merged.values()];
}

function mergeSalesProducts(incomeProducts) {
  const merged = new Map();
  for (const item of incomeProducts) {
    const current = merged.get(item.productId) ?? {
      productId: item.productId,
      productName: item.productName,
      quantity: 0,
      grossSales: 0,
      incomeReceived: 0,
      fees: 0,
    };
    current.productName = current.productName || item.productName;
    if (Number(item.quantity ?? 0) > 0) current.quantity = Number(item.quantity ?? 0);
    if (Number(item.grossSales ?? 0) > 0) current.grossSales = Number(item.grossSales ?? 0);
    current.incomeReceived += Number(item.incomeReceived ?? 0);
    current.fees += Number(item.fees ?? 0);
    merged.set(item.productId, current);
  }
  return [...merged.values()];
}

app.get("/api/health", asyncRoute(async (_req, res) => {
  const memory = process.memoryUsage();
  res.json({
    ok: true,
    db: dbKind,
    memoryMb: {
      rss: Math.round(memory.rss / 1024 / 1024),
      heapUsed: Math.round(memory.heapUsed / 1024 / 1024),
    },
  });
}));

app.get("/api/stores", asyncRoute(async (_req, res) => {
  const stores = await all("SELECT id, name, created_at FROM stores ORDER BY name");
  res.json(stores);
}));

app.post("/api/stores", asyncRoute(async (req, res) => {
  const name = String(req.body.name ?? "").trim();
  if (!name) return res.status(400).json({ error: "Nama toko wajib diisi." });
  await run("INSERT INTO stores (name) VALUES (?) ON CONFLICT(name) DO NOTHING", [name]);
  const store = await get("SELECT id, name, created_at FROM stores WHERE name = ?", [name]);
  res.status(201).json(store);
}));

app.post("/api/imports", upload.fields([
  { name: "ads", maxCount: 1 },
  { name: "income", maxCount: 1 },
  { name: "stats", maxCount: 1 },
]), asyncUploadRoute(async (req, res) => {
  const storeId = Number(req.body.storeId);
  const period = periodFrom(req.body.year, req.body.month);
  if (!storeId) return res.status(400).json({ error: "Toko wajib dipilih." });
  const store = await get("SELECT * FROM stores WHERE id = ?", [storeId]);
  if (!store) return res.status(404).json({ error: "Toko tidak ditemukan." });

  const files = {
    ads: requireFile(req.files, "ads"),
    income: requireFile(req.files, "income"),
    stats: requireFile(req.files, "stats"),
  };

  const { parseShopeeFile } = await loadShopeeParser();
  const parsed = {
    ads: parseShopeeFile(files.ads, "ads"),
    income: parseShopeeFile(files.income, "income"),
    stats: parseShopeeFile(files.stats, "stats"),
  };

  const salesProducts = mergeSalesProducts(parsed.income.products);
  const adProducts = parsed.ads.products;

  await transaction(async (tx) => {
    for (const table of ["imports", "product_sales", "ad_stats", "order_status_stats", "raw_rows"]) {
      await tx.run(`DELETE FROM ${table} WHERE store_id = ? AND marketplace = 'shopee' AND period = ?`, [storeId, period]);
    }

    for (const [kind, payload] of Object.entries(parsed)) {
      await tx.run(
        "INSERT INTO imports (store_id, marketplace, period, kind, filename, row_count) VALUES (?, 'shopee', ?, ?, ?, ?)",
        [storeId, period, kind, files[kind].originalname, payload.rows.length],
      );
      for (const row of payload.rows) {
        await tx.run(
          "INSERT INTO raw_rows (store_id, marketplace, period, kind, row_json) VALUES (?, 'shopee', ?, ?, ?)",
          [storeId, period, kind, JSON.stringify(row)],
        );
      }
    }

    for (const item of salesProducts) {
      await tx.run(
        `INSERT INTO product_sales
          (store_id, marketplace, period, product_id, product_name, quantity, gross_sales, income_received, fees, raw_json)
        VALUES (?, 'shopee', ?, ?, ?, ?, ?, ?, ?, ?)`,
        [storeId, period, item.productId, item.productName, item.quantity, item.grossSales, item.incomeReceived, item.fees, null],
      );
      await tx.run(
        `INSERT INTO product_mappings (store_id, product_id, product_name)
        VALUES (?, ?, ?)
        ON CONFLICT(store_id, product_id) DO UPDATE SET
          product_name = COALESCE(NULLIF(product_mappings.product_name, ''), excluded.product_name),
          updated_at = CURRENT_TIMESTAMP`,
        [storeId, item.productId, item.productName],
      );
    }

    for (const item of adProducts) {
      await tx.run(
        `INSERT INTO ad_stats
          (store_id, marketplace, period, product_id, product_name, ad_spend, impressions, clicks, orders, ad_sales, raw_json)
        VALUES (?, 'shopee', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [storeId, period, item.productId, item.productName, item.adSpend, item.impressions, item.clicks, item.orders, item.adSales, null],
      );
      await tx.run(
        `INSERT INTO product_mappings (store_id, product_id, product_name)
        VALUES (?, ?, ?)
        ON CONFLICT(store_id, product_id) DO UPDATE SET
          product_name = COALESCE(NULLIF(product_mappings.product_name, ''), excluded.product_name),
          updated_at = CURRENT_TIMESTAMP`,
        [storeId, item.productId, item.productName],
      );
    }

    for (const item of parsed.stats.statusRows ?? []) {
      await tx.run(
        `INSERT INTO order_status_stats
          (store_id, marketplace, period, status, gross_sales, total_orders, canceled_orders, returned_orders, buyers, visitors, raw_json)
        VALUES (?, 'shopee', ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(store_id, period, status) DO UPDATE SET
          gross_sales = excluded.gross_sales,
          total_orders = excluded.total_orders,
          canceled_orders = excluded.canceled_orders,
          returned_orders = excluded.returned_orders,
          buyers = excluded.buyers,
          visitors = excluded.visitors,
          raw_json = excluded.raw_json`,
        [
          storeId,
          period,
          item.status,
          item.grossSales,
          item.totalOrders,
          item.canceledOrders,
          item.returnedOrders,
          item.buyers,
          item.visitors,
          JSON.stringify(item.raw),
        ],
      );
    }
  });

  res.json({
    ok: true,
    storeId,
    period,
    rows: {
      ads: parsed.ads.rows.length,
      income: parsed.income.rows.length,
      stats: parsed.stats.rows.length,
    },
    headers: {
      ads: parsed.ads.headers,
      income: parsed.income.headers,
      stats: parsed.stats.headers,
    },
  });
}));

app.post("/api/imports/tiktok", upload.fields([
  { name: "income", maxCount: 1 },
  { name: "orders", maxCount: 1 },
]), asyncUploadRoute(async (req, res) => {
  const storeId = Number(req.body.storeId);
  const period = periodFrom(req.body.year, req.body.month);
  if (!storeId) return res.status(400).json({ error: "Toko wajib dipilih." });
  const store = await get("SELECT * FROM stores WHERE id = ?", [storeId]);
  if (!store) return res.status(404).json({ error: "Toko tidak ditemukan." });

  const files = {
    income: requireFile(req.files, "income"),
    orders: requireFile(req.files, "orders"),
  };
  const { parseTikTokFiles } = await loadTikTokParser();
  const parsed = parseTikTokFiles(files.income, files.orders);
  const { products, statusRows, summary } = parsed.reconciled;

  await transaction(async (tx) => {
    for (const table of ["imports", "product_sales", "order_status_stats", "raw_rows"]) {
      await tx.run(`DELETE FROM ${table} WHERE store_id = ? AND marketplace = 'tiktok' AND period = ?`, [storeId, period]);
    }
    await tx.run(
      "DELETE FROM marketplace_summaries WHERE store_id = ? AND marketplace = 'tiktok' AND period = ?",
      [storeId, period],
    );

    const uploadKinds = [
      ["tiktok_income", files.income, parsed.income.rows],
      ["tiktok_orders", files.orders, parsed.orders.rows],
    ];
    for (const [kind, file, rows] of uploadKinds) {
      await tx.run(
        `INSERT INTO imports (store_id, marketplace, period, kind, filename, row_count)
        VALUES (?, 'tiktok', ?, ?, ?, ?)`,
        [storeId, period, kind, file.originalname, rows.length],
      );
      for (const row of rows) {
        await tx.run(
          `INSERT INTO raw_rows (store_id, marketplace, period, kind, row_json)
          VALUES (?, 'tiktok', ?, ?, ?)`,
          [storeId, period, kind, JSON.stringify(row)],
        );
      }
    }

    for (const item of products) {
      await tx.run(
        `INSERT INTO product_sales
          (store_id, marketplace, period, product_id, seller_sku, product_name, quantity, gross_sales, income_received, fees, raw_json)
        VALUES (?, 'tiktok', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          storeId,
          period,
          item.productId,
          item.sellerSku,
          item.productName,
          item.quantity,
          item.grossSales,
          item.incomeReceived,
          item.fees,
          null,
        ],
      );
      const existingMapping = await tx.get(
        "SELECT id FROM product_mappings WHERE store_id = ? AND LOWER(sku) = LOWER(?)",
        [storeId, item.sellerSku],
      );
      if (!existingMapping) {
        await tx.run(
          `INSERT INTO product_mappings (store_id, product_id, product_name, sku)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(store_id, product_id) DO UPDATE SET
            product_name = excluded.product_name,
            sku = excluded.sku,
            updated_at = CURRENT_TIMESTAMP`,
          [storeId, item.productId, item.productName, item.sellerSku],
        );
      }
    }

    for (const item of statusRows) {
      const statusKey = `tiktok:${item.status}`;
      await tx.run(
        `INSERT INTO order_status_stats
          (store_id, marketplace, period, status, gross_sales, total_orders, canceled_orders, returned_orders, buyers, visitors, raw_json)
        VALUES (?, 'tiktok', ?, ?, ?, ?, ?, ?, 0, 0, ?)
        ON CONFLICT(store_id, period, status) DO UPDATE SET
          marketplace = excluded.marketplace,
          gross_sales = excluded.gross_sales,
          total_orders = excluded.total_orders,
          canceled_orders = excluded.canceled_orders,
          returned_orders = excluded.returned_orders,
          raw_json = excluded.raw_json`,
        [
          storeId,
          period,
          statusKey,
          item.grossSales,
          item.totalOrders,
          item.status.toLowerCase() === "dibatalkan" ? item.totalOrders : 0,
          item.returnedUnits,
          JSON.stringify(item),
        ],
      );
    }

    await tx.run(
      `INSERT INTO marketplace_summaries
        (store_id, marketplace, period, gross_sales, income_received, fees, income_orders,
          matched_orders, unmatched_orders, unmatched_income, total_orders, completed_orders,
          canceled_orders, returned_units, fee_breakdown_json)
      VALUES (?, 'tiktok', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(store_id, marketplace, period) DO UPDATE SET
        gross_sales = excluded.gross_sales,
        income_received = excluded.income_received,
        fees = excluded.fees,
        income_orders = excluded.income_orders,
        matched_orders = excluded.matched_orders,
        unmatched_orders = excluded.unmatched_orders,
        unmatched_income = excluded.unmatched_income,
        total_orders = excluded.total_orders,
        completed_orders = excluded.completed_orders,
        canceled_orders = excluded.canceled_orders,
        returned_units = excluded.returned_units,
        fee_breakdown_json = excluded.fee_breakdown_json`,
      [
        storeId,
        period,
        summary.grossSales,
        summary.incomeReceived,
        summary.fees,
        summary.incomeOrders,
        summary.matchedOrders,
        summary.unmatchedOrders,
        summary.unmatchedIncome,
        summary.totalOrders,
        summary.completedOrders,
        summary.canceledOrders,
        summary.returnedUnits,
        JSON.stringify(summary.feeBreakdown),
      ],
    );
  });

  res.json({
    ok: true,
    marketplace: "tiktok",
    storeId,
    period,
    rows: { income: parsed.income.rows.length, orders: parsed.orders.rows.length },
    reconciliation: {
      incomeOrders: summary.incomeOrders,
      matchedOrders: summary.matchedOrders,
      unmatchedOrders: summary.unmatchedOrders,
    },
  });
}));

app.get("/api/report", asyncRoute(async (req, res) => {
  const storeId = Number(req.query.storeId);
  if (!storeId) return res.status(400).json({ error: "storeId wajib diisi." });
  const marketplace = req.query.marketplace === "tiktok" ? "tiktok" : "shopee";
  const report = await buildReport({
    storeId,
    year: req.query.year ?? new Date().getFullYear(),
    month: req.query.month ?? "all",
    marketplace,
  });
  res.json(report);
}));

app.get("/api/annual-summary", asyncRoute(async (req, res) => {
  const report = await buildAnnualSummary({
    year: req.query.year ?? new Date().getFullYear(),
  });
  res.json(report);
}));

app.get("/api/mappings", asyncRoute(async (req, res) => {
  const storeId = Number(req.query.storeId);
  if (!storeId) return res.status(400).json({ error: "storeId wajib diisi." });
  const rows = await all(
    "SELECT id, product_id, product_name, sku, cost_price, updated_at FROM product_mappings WHERE store_id = ? ORDER BY product_name, product_id",
    [storeId],
  );
  res.json(rows);
}));

app.put("/api/mappings/:id", asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const sku = String(req.body.sku ?? "").trim();
  const costPrice = Number(req.body.costPrice ?? 0);
  await run(
    "UPDATE product_mappings SET sku = ?, cost_price = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
    [sku, Number.isFinite(costPrice) ? costPrice : 0, id],
  );
  const row = await get("SELECT id, product_id, product_name, sku, cost_price, updated_at FROM product_mappings WHERE id = ?", [id]);
  res.json(row);
}));

app.post("/api/mappings/bulk", asyncRoute(async (req, res) => {
  const storeId = Number(req.body.storeId);
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!storeId) return res.status(400).json({ error: "Toko wajib dipilih." });
  if (!items.length) return res.status(400).json({ error: "Tidak ada data mapping untuk disimpan." });

  const ids = items.map((item) => Number(item.id)).filter(Boolean);
  if (ids.length !== items.length) return res.status(400).json({ error: "Ada baris mapping yang tidak valid." });

  const normalizedSkus = new Map();
  for (const item of items) {
    const sku = String(item.sku ?? "").trim();
    const normalized = sku.toLowerCase();
    if (!normalized) continue;
    if (normalizedSkus.has(normalized)) {
      return res.status(400).json({
        error: `SKU "${sku}" duplikat pada form. Setiap SKU hanya boleh dipakai satu produk.`,
      });
    }
    normalizedSkus.set(normalized, Number(item.id));
  }

  const placeholders = ids.map(() => "?").join(",");
  const existingRows = await all(
    `SELECT id, store_id, product_id, product_name, sku FROM product_mappings WHERE id IN (${placeholders})`,
    ids,
  );
  if (existingRows.length !== ids.length) return res.status(404).json({ error: "Sebagian mapping tidak ditemukan." });
  if (existingRows.some((row) => Number(row.store_id) !== storeId)) {
    return res.status(400).json({ error: "Ada mapping yang tidak sesuai dengan toko aktif." });
  }

  if (normalizedSkus.size) {
    const skuValues = [...normalizedSkus.keys()];
    const skuPlaceholders = skuValues.map(() => "?").join(",");
    const conflictRows = await all(
      `SELECT id, sku FROM product_mappings
      WHERE store_id = ?
        AND sku IS NOT NULL
        AND TRIM(sku) <> ''
        AND LOWER(sku) IN (${skuPlaceholders})`,
      [storeId, ...skuValues],
    );
    const conflicts = conflictRows.filter((row) => normalizedSkus.get(String(row.sku).toLowerCase()) !== Number(row.id));
    if (conflicts.length) {
      const skuList = [...new Set(conflicts.map((row) => row.sku))].join(", ");
      return res.status(400).json({ error: `SKU sudah dipakai produk lain: ${skuList}.` });
    }
  }

  await transaction(async (tx) => {
    for (const item of items) {
      const sku = String(item.sku ?? "").trim();
      const costPrice = Number(item.costPrice ?? 0);
      await tx.run(
        "UPDATE product_mappings SET sku = ?, cost_price = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND store_id = ?",
        [sku, Number.isFinite(costPrice) ? Math.round(costPrice) : 0, Number(item.id), storeId],
      );
    }
  });

  const rows = await all(
    "SELECT id, product_id, product_name, sku, cost_price, updated_at FROM product_mappings WHERE store_id = ? ORDER BY product_name, product_id",
    [storeId],
  );
  res.json({ ok: true, saved: items.length, rows });
}));

const distDir = path.join(__dirname, "..", "dist");
app.use(express.static(distDir));
app.get("*", (_req, res) => {
  res.sendFile(path.join(distDir, "index.html"));
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(400).json({ error: error.message ?? "Terjadi kesalahan." });
});

await migrate();

app.listen(port, () => {
  console.log(`SalesPilot API running on http://localhost:${port} (${dbKind})`);
});
