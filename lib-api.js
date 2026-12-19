import { all, get, run, runBatch } from "./lib-db.js";
import { buildAnnualSummary, buildReport, periodFrom } from "./lib-reporting.js";
import { parseShopeeFile } from "./lib-shopee-parser.js";
import { parseTikTokFiles } from "./lib-tiktok-parser.js";

const MAX_MAPPING_IMAGE_LENGTH = 500_000;
const MAPPING_IMAGE_PATTERN = /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=\r\n]+$/i;

function normalizeMappingImage(value) {
  if (value === null || value === "") return null;
  if (typeof value !== "string") {
    throw new Error("Format gambar produk tidak valid. Gunakan JPG, PNG, atau WebP.");
  }
  if (value.length > MAX_MAPPING_IMAGE_LENGTH) {
    throw new Error("Ukuran gambar produk terlalu besar setelah dikompresi.");
  }
  if (!MAPPING_IMAGE_PATTERN.test(value)) {
    throw new Error("Format gambar produk tidak valid. Gunakan JPG, PNG, atau WebP.");
  }
  return value;
}

function normalizedPrice(value) {
  const price = Number(value);
  return Number.isFinite(price) ? Math.max(0, Math.round(price)) : 0;
}

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };
const MAX_FILE_SIZE = 30 * 1024 * 1024;

function json(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: JSON_HEADERS });
}

function badRequest(message, status = 400) {
  return json({ error: message }, status);
}

function mappingImageResponse(imageBase64) {
  const match = String(imageBase64 ?? "").match(/^data:(image\/(?:jpeg|png|webp));base64,([a-z0-9+/=\r\n]+)$/i);
  if (!match) return badRequest("Gambar produk tidak ditemukan.", 404);
  return new Response(Buffer.from(match[2], "base64"), {
    status: 200,
    headers: {
      "content-type": match[1].toLowerCase(),
      "cache-control": "private, no-cache",
      "x-content-type-options": "nosniff",
    },
  });
}

function entry(sql, params = []) {
  return { sql, params };
}

async function bodyJson(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

async function uploadedFile(form, name) {
  const file = form.get(name);
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error(`File ${name} wajib di-upload.`);
  }
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`File ${name} melebihi batas 30 MB.`);
  }
  return {
    originalname: file.name || `${name}.xlsx`,
    buffer: new Uint8Array(await file.arrayBuffer()),
  };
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

async function importShopee(request) {
  const form = await request.formData();
  const storeId = Number(form.get("storeId"));
  const period = periodFrom(form.get("year"), form.get("month"));
  if (!storeId) return badRequest("Toko wajib dipilih.");
  if (!await get("SELECT id FROM stores WHERE id = ?", [storeId])) return badRequest("Toko tidak ditemukan.", 404);

  const files = {
    ads: await uploadedFile(form, "ads"),
    income: await uploadedFile(form, "income"),
    stats: await uploadedFile(form, "stats"),
  };
  const parsed = {
    ads: parseShopeeFile(files.ads, "ads"),
    income: parseShopeeFile(files.income, "income"),
    stats: parseShopeeFile(files.stats, "stats"),
  };
  const salesProducts = mergeSalesProducts(parsed.income.products);
  const statements = [];

  for (const table of ["imports", "product_sales", "ad_stats", "order_status_stats", "raw_rows"]) {
    statements.push(entry(`DELETE FROM ${table} WHERE store_id = ? AND marketplace = 'shopee' AND period = ?`, [storeId, period]));
  }
  for (const [kind, payload] of Object.entries(parsed)) {
    statements.push(entry(
      "INSERT INTO imports (store_id, marketplace, period, kind, filename, row_count) VALUES (?, 'shopee', ?, ?, ?, ?)",
      [storeId, period, kind, files[kind].originalname, payload.rows.length],
    ));
    for (const row of payload.rows) {
      statements.push(entry(
        "INSERT INTO raw_rows (store_id, marketplace, period, kind, row_json) VALUES (?, 'shopee', ?, ?, ?)",
        [storeId, period, kind, JSON.stringify(row)],
      ));
    }
  }
  for (const item of salesProducts) {
    statements.push(entry(
      `INSERT INTO product_sales
        (store_id, marketplace, period, product_id, product_name, quantity, gross_sales, income_received, fees, raw_json)
       VALUES (?, 'shopee', ?, ?, ?, ?, ?, ?, ?, ?)`,
      [storeId, period, item.productId, item.productName, item.quantity, item.grossSales, item.incomeReceived, item.fees, null],
    ));
    statements.push(entry(
      `INSERT INTO product_mappings (store_id, product_id, product_name)
       VALUES (?, ?, ?)
       ON CONFLICT(store_id, product_id) DO UPDATE SET
         product_name = COALESCE(NULLIF(product_mappings.product_name, ''), excluded.product_name),
         updated_at = CURRENT_TIMESTAMP`,
      [storeId, item.productId, item.productName],
    ));
  }
  for (const item of parsed.ads.products) {
    statements.push(entry(
      `INSERT INTO ad_stats
        (store_id, marketplace, period, product_id, product_name, ad_spend, impressions, clicks, orders, ad_sales, raw_json)
       VALUES (?, 'shopee', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [storeId, period, item.productId, item.productName, item.adSpend, item.impressions, item.clicks, item.orders, item.adSales, null],
    ));
    if (!item.isUnallocated) {
      statements.push(entry(
        `INSERT INTO product_mappings (store_id, product_id, product_name)
         VALUES (?, ?, ?)
         ON CONFLICT(store_id, product_id) DO UPDATE SET
           product_name = COALESCE(NULLIF(product_mappings.product_name, ''), excluded.product_name),
           updated_at = CURRENT_TIMESTAMP`,
        [storeId, item.productId, item.productName],
      ));
    }
  }
  for (const item of parsed.stats.statusRows ?? []) {
    statements.push(entry(
      `INSERT INTO order_status_stats
        (store_id, marketplace, period, status, gross_sales, total_orders, canceled_orders, returned_orders, buyers, visitors, raw_json)
       VALUES (?, 'shopee', ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(store_id, period, status) DO UPDATE SET
         marketplace = excluded.marketplace, gross_sales = excluded.gross_sales,
         total_orders = excluded.total_orders, canceled_orders = excluded.canceled_orders,
         returned_orders = excluded.returned_orders, buyers = excluded.buyers,
         visitors = excluded.visitors, raw_json = excluded.raw_json`,
      [storeId, period, item.status, item.grossSales, item.totalOrders, item.canceledOrders,
        item.returnedOrders, item.buyers, item.visitors, JSON.stringify(item.raw)],
    ));
  }
  await runBatch(statements);

  return json({
    ok: true,
    storeId,
    period,
    rows: Object.fromEntries(Object.entries(parsed).map(([kind, payload]) => [kind, payload.rows.length])),
    headers: Object.fromEntries(Object.entries(parsed).map(([kind, payload]) => [kind, payload.headers])),
  });
}

async function importTikTok(request) {
  const form = await request.formData();
  const storeId = Number(form.get("storeId"));
  const period = periodFrom(form.get("year"), form.get("month"));
  if (!storeId) return badRequest("Toko wajib dipilih.");
  if (!await get("SELECT id FROM stores WHERE id = ?", [storeId])) return badRequest("Toko tidak ditemukan.", 404);

  const files = {
    income: await uploadedFile(form, "income"),
    orders: await uploadedFile(form, "orders"),
  };
  const parsed = parseTikTokFiles(files.income, files.orders);
  const { products, statusRows, summary } = parsed.reconciled;
  const mappings = await all("SELECT sku FROM product_mappings WHERE store_id = ? AND sku IS NOT NULL", [storeId]);
  const knownSkus = new Set(mappings.map((row) => String(row.sku).trim().toLowerCase()).filter(Boolean));
  const statements = [];

  for (const table of ["imports", "product_sales", "order_status_stats", "raw_rows"]) {
    statements.push(entry(`DELETE FROM ${table} WHERE store_id = ? AND marketplace = 'tiktok' AND period = ?`, [storeId, period]));
  }
  statements.push(entry(
    "DELETE FROM marketplace_summaries WHERE store_id = ? AND marketplace = 'tiktok' AND period = ?",
    [storeId, period],
  ));
  for (const [kind, file, rows] of [
    ["tiktok_income", files.income, parsed.income.rows],
    ["tiktok_orders", files.orders, parsed.orders.rows],
  ]) {
    statements.push(entry(
      "INSERT INTO imports (store_id, marketplace, period, kind, filename, row_count) VALUES (?, 'tiktok', ?, ?, ?, ?)",
      [storeId, period, kind, file.originalname, rows.length],
    ));
    for (const row of rows) {
      statements.push(entry(
        "INSERT INTO raw_rows (store_id, marketplace, period, kind, row_json) VALUES (?, 'tiktok', ?, ?, ?)",
        [storeId, period, kind, JSON.stringify(row)],
      ));
    }
  }
  for (const item of products) {
    statements.push(entry(
      `INSERT INTO product_sales
        (store_id, marketplace, period, product_id, seller_sku, product_name, quantity, gross_sales, income_received, fees, raw_json)
       VALUES (?, 'tiktok', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [storeId, period, item.productId, item.sellerSku, item.productName, item.quantity,
        item.grossSales, item.incomeReceived, item.fees, null],
    ));
    const normalizedSku = String(item.sellerSku ?? "").trim().toLowerCase();
    if (normalizedSku && !knownSkus.has(normalizedSku)) {
      statements.push(entry(
        `INSERT INTO product_mappings (store_id, product_id, product_name, sku)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(store_id, product_id) DO UPDATE SET
           product_name = excluded.product_name, sku = excluded.sku, updated_at = CURRENT_TIMESTAMP`,
        [storeId, item.productId, item.productName, item.sellerSku],
      ));
      knownSkus.add(normalizedSku);
    }
  }
  for (const item of statusRows) {
    const statusKey = `tiktok:${item.status}`;
    statements.push(entry(
      `INSERT INTO order_status_stats
        (store_id, marketplace, period, status, gross_sales, total_orders, canceled_orders, returned_orders, buyers, visitors, raw_json)
       VALUES (?, 'tiktok', ?, ?, ?, ?, ?, ?, 0, 0, ?)
       ON CONFLICT(store_id, period, status) DO UPDATE SET
         marketplace = excluded.marketplace, gross_sales = excluded.gross_sales,
         total_orders = excluded.total_orders, canceled_orders = excluded.canceled_orders,
         returned_orders = excluded.returned_orders, raw_json = excluded.raw_json`,
      [storeId, period, statusKey, item.grossSales, item.totalOrders,
        item.status.toLowerCase() === "dibatalkan" ? item.totalOrders : 0,
        item.returnedUnits, JSON.stringify(item)],
    ));
  }
  statements.push(entry(
    `INSERT INTO marketplace_summaries
      (store_id, marketplace, period, gross_sales, income_received, fees, income_orders,
       matched_orders, unmatched_orders, unmatched_income, total_orders, completed_orders,
       canceled_orders, returned_units, fee_breakdown_json)
     VALUES (?, 'tiktok', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(store_id, marketplace, period) DO UPDATE SET
       gross_sales = excluded.gross_sales, income_received = excluded.income_received,
       fees = excluded.fees, income_orders = excluded.income_orders,
       matched_orders = excluded.matched_orders, unmatched_orders = excluded.unmatched_orders,
       unmatched_income = excluded.unmatched_income, total_orders = excluded.total_orders,
       completed_orders = excluded.completed_orders, canceled_orders = excluded.canceled_orders,
       returned_units = excluded.returned_units, fee_breakdown_json = excluded.fee_breakdown_json`,
    [storeId, period, summary.grossSales, summary.incomeReceived, summary.fees,
      summary.incomeOrders, summary.matchedOrders, summary.unmatchedOrders,
      summary.unmatchedIncome, summary.totalOrders, summary.completedOrders,
      summary.canceledOrders, summary.returnedUnits, JSON.stringify(summary.feeBreakdown)],
  ));
  await runBatch(statements);

  return json({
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
}

async function saveMappings(request) {
  const body = await bodyJson(request);
  const storeId = Number(body.storeId);
  const items = Array.isArray(body.items) ? body.items : [];
  if (!storeId) return badRequest("Toko wajib dipilih.");
  if (!items.length) return badRequest("Tidak ada data mapping untuk disimpan.");

  const ids = items.map((item) => Number(item.id)).filter(Boolean);
  if (ids.length !== items.length) return badRequest("Ada baris mapping yang tidak valid.");
  const normalizedSkus = new Map();
  for (const item of items) {
    if (item.imageChanged === true) normalizeMappingImage(item.imageBase64);
    const sku = String(item.sku ?? "").trim();
    const normalized = sku.toLowerCase();
    if (!normalized) continue;
    if (normalizedSkus.has(normalized)) {
      return badRequest(`SKU "${sku}" duplikat pada form. Setiap SKU hanya boleh dipakai satu produk.`);
    }
    normalizedSkus.set(normalized, Number(item.id));
  }

  const placeholders = ids.map(() => "?").join(",");
  const existingRows = await all(
    `SELECT id, store_id, product_id, product_name, sku FROM product_mappings WHERE id IN (${placeholders})`,
    ids,
  );
  if (existingRows.length !== ids.length) return badRequest("Sebagian mapping tidak ditemukan.", 404);
  if (existingRows.some((row) => Number(row.store_id) !== storeId)) {
    return badRequest("Ada mapping yang tidak sesuai dengan toko aktif.");
  }
  if (normalizedSkus.size) {
    const skuValues = [...normalizedSkus.keys()];
    const skuPlaceholders = skuValues.map(() => "?").join(",");
    const conflictRows = await all(
      `SELECT id, sku FROM product_mappings
       WHERE store_id = ? AND sku IS NOT NULL AND TRIM(sku) <> ''
         AND LOWER(sku) IN (${skuPlaceholders})`,
      [storeId, ...skuValues],
    );
    const conflicts = conflictRows.filter((row) => normalizedSkus.get(String(row.sku).toLowerCase()) !== Number(row.id));
    if (conflicts.length) {
      const skuList = [...new Set(conflicts.map((row) => row.sku))].join(", ");
      return badRequest(`SKU sudah dipakai produk lain: ${skuList}.`);
    }
  }

  await runBatch(items.map((item) => entry(
    `UPDATE product_mappings
     SET sku = ?, cost_price = ?, wholesale_price = ?,
         image_base64 = CASE WHEN ? THEN ? ELSE image_base64 END,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND store_id = ?`,
    [
      String(item.sku ?? "").trim(),
      normalizedPrice(item.costPrice),
      normalizedPrice(item.wholesalePrice),
      item.imageChanged === true,
      item.imageChanged === true ? normalizeMappingImage(item.imageBase64) : null,
      Number(item.id),
      storeId,
    ],
  )));
  const rows = await all(
    `SELECT id, product_id, product_name, sku, cost_price, wholesale_price, image_base64, updated_at
     FROM product_mappings WHERE store_id = ? ORDER BY product_name, product_id`,
    [storeId],
  );
  return json({ ok: true, saved: items.length, rows });
}

export async function handleApi(request, pathParts = []) {
  try {
    const path = pathParts.join("/");
    const url = new URL(request.url);

    if (request.method === "GET" && path === "health") {
      const database = await get("SELECT current_database() AS name");
      return json({
        ok: true,
        db: "postgresql",
        database: database?.name,
        runtime: "nextjs-node",
      });
    }
    if (request.method === "GET" && path === "stores") {
      return json(await all("SELECT id, name, created_at FROM stores ORDER BY name"));
    }
    if (request.method === "POST" && path === "stores") {
      const body = await bodyJson(request);
      const name = String(body.name ?? "").trim();
      if (!name) return badRequest("Nama toko wajib diisi.");
      await run("INSERT INTO stores (name) VALUES (?) ON CONFLICT(name) DO NOTHING", [name]);
      return json(await get("SELECT id, name, created_at FROM stores WHERE name = ?", [name]), 201);
    }
    if (request.method === "POST" && path === "imports") return await importShopee(request);
    if (request.method === "POST" && path === "imports/tiktok") return await importTikTok(request);
    if (request.method === "GET" && path === "report") {
      const storeId = Number(url.searchParams.get("storeId"));
      if (!storeId) return badRequest("storeId wajib diisi.");
      return json(await buildReport({
        storeId,
        year: url.searchParams.get("year") ?? new Date().getFullYear(),
        month: url.searchParams.get("month") ?? "all",
        marketplace: url.searchParams.get("marketplace") === "tiktok" ? "tiktok" : "shopee",
      }));
    }
    if (request.method === "GET" && path === "annual-summary") {
      return json(await buildAnnualSummary({ year: url.searchParams.get("year") ?? new Date().getFullYear() }));
    }
    if (request.method === "GET" && path === "mappings") {
      const storeId = Number(url.searchParams.get("storeId"));
      if (!storeId) return badRequest("storeId wajib diisi.");
      return json(await all(
        `SELECT id, product_id, product_name, sku, cost_price, wholesale_price, image_base64, updated_at
         FROM product_mappings WHERE store_id = ? ORDER BY product_name, product_id`,
        [storeId],
      ));
    }
    if (request.method === "GET" && /^mappings\/\d+\/image$/.test(path)) {
      const mapping = await get("SELECT image_base64 FROM product_mappings WHERE id = ?", [Number(pathParts[1])]);
      return mappingImageResponse(mapping?.image_base64);
    }
    if (request.method === "PUT" && /^mappings\/\d+$/.test(path)) {
      const id = Number(pathParts[1]);
      const body = await bodyJson(request);
      const sku = String(body.sku ?? "").trim();
      const imageChanged = body.imageChanged === true;
      await run(
        `UPDATE product_mappings
         SET sku = ?, cost_price = ?, wholesale_price = ?,
             image_base64 = CASE WHEN ? THEN ? ELSE image_base64 END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [sku, normalizedPrice(body.costPrice), normalizedPrice(body.wholesalePrice), imageChanged,
          imageChanged ? normalizeMappingImage(body.imageBase64) : null, id],
      );
      return json(await get(
        `SELECT id, product_id, product_name, sku, cost_price, wholesale_price, image_base64, updated_at
         FROM product_mappings WHERE id = ?`,
        [id],
      ));
    }
    if (request.method === "POST" && path === "mappings/bulk") return await saveMappings(request);
    return badRequest("Endpoint tidak ditemukan.", 404);
  } catch (error) {
    console.error(error);
    return badRequest(error?.message ?? "Terjadi kesalahan.");
  }
}
