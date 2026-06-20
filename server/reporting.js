import { all, get } from "./db.js";

export function periodFrom(year, month) {
  const y = Number(year);
  const m = Number(month);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new Error("Tahun tidak valid.");
  if (!Number.isInteger(m) || m < 1 || m > 12) throw new Error("Bulan tidak valid.");
  return `${y}-${String(m).padStart(2, "0")}`;
}

export function periodRange({ year, month }) {
  if (month && month !== "all") {
    const period = periodFrom(year, month);
    return { start: period, end: period };
  }
  const y = Number(year);
  if (!Number.isInteger(y) || y < 2000 || y > 2100) throw new Error("Tahun tidak valid.");
  return { start: `${y}-01`, end: `${y}-12` };
}

export async function buildReport({ storeId, year, month }) {
  const range = periodRange({ year, month });
  const rows = await all(
    `SELECT
      COALESCE(ps.product_id, ads.product_id) AS product_id,
      COALESCE(ps.product_name, ads.product_name) AS product_name,
      COALESCE(SUM(ps.quantity), 0) AS quantity,
      COALESCE(SUM(ps.gross_sales), 0) AS gross_sales,
      COALESCE(SUM(ps.income_received), 0) AS income_received,
      COALESCE(SUM(ps.fees), 0) AS fees,
      COALESCE(SUM(ads.ad_spend), 0) AS ad_spend,
      COALESCE(SUM(ads.impressions), 0) AS impressions,
      COALESCE(SUM(ads.clicks), 0) AS clicks,
      COALESCE(SUM(ads.orders), 0) AS ad_orders,
      COALESCE(SUM(ads.ad_sales), 0) AS ad_sales,
      COALESCE(pm.sku, '') AS sku,
      COALESCE(pm.cost_price, 0) AS cost_price
    FROM product_sales ps
    FULL OUTER JOIN ad_stats ads
      ON ads.store_id = ps.store_id AND ads.period = ps.period AND ads.product_id = ps.product_id
    LEFT JOIN product_mappings pm
      ON pm.store_id = COALESCE(ps.store_id, ads.store_id)
      AND pm.product_id = COALESCE(ps.product_id, ads.product_id)
    WHERE COALESCE(ps.store_id, ads.store_id) = ?
      AND COALESCE(ps.period, ads.period) BETWEEN ? AND ?
    GROUP BY COALESCE(ps.product_id, ads.product_id), COALESCE(ps.product_name, ads.product_name), pm.sku, pm.cost_price
    ORDER BY gross_sales DESC`,
    [storeId, range.start, range.end],
  ).catch(async () => {
    const sales = await all(
      `SELECT product_id, product_name,
        SUM(quantity) quantity, SUM(gross_sales) gross_sales, SUM(income_received) income_received, SUM(fees) fees
      FROM product_sales WHERE store_id = ? AND period BETWEEN ? AND ?
      GROUP BY product_id, product_name`,
      [storeId, range.start, range.end],
    );
    const ads = await all(
      `SELECT product_id, product_name,
        SUM(ad_spend) ad_spend, SUM(impressions) impressions, SUM(clicks) clicks, SUM(orders) ad_orders, SUM(ad_sales) ad_sales
      FROM ad_stats WHERE store_id = ? AND period BETWEEN ? AND ?
      GROUP BY product_id, product_name`,
      [storeId, range.start, range.end],
    );
    const mappings = await all("SELECT product_id, sku, cost_price FROM product_mappings WHERE store_id = ?", [storeId]);
    const merged = new Map();
    const ensure = (row) => {
      const productId = row.product_id;
      const current = merged.get(productId) ?? {
        product_id: productId,
        product_name: row.product_name,
        quantity: 0,
        gross_sales: 0,
        income_received: 0,
        fees: 0,
        ad_spend: 0,
        impressions: 0,
        clicks: 0,
        ad_orders: 0,
        ad_sales: 0,
        sku: "",
        cost_price: 0,
      };
      current.product_name = current.product_name || row.product_name;
      merged.set(productId, current);
      return current;
    };
    for (const row of sales) {
      const current = ensure(row);
      current.quantity += Number(row.quantity ?? 0);
      current.gross_sales += Number(row.gross_sales ?? 0);
      current.income_received += Number(row.income_received ?? 0);
      current.fees += Number(row.fees ?? 0);
    }
    for (const row of ads) {
      const current = ensure(row);
      current.ad_spend += Number(row.ad_spend ?? 0);
      current.impressions += Number(row.impressions ?? 0);
      current.clicks += Number(row.clicks ?? 0);
      current.ad_orders += Number(row.ad_orders ?? 0);
      current.ad_sales += Number(row.ad_sales ?? 0);
    }
    for (const mapping of mappings) {
      if (merged.has(mapping.product_id)) Object.assign(merged.get(mapping.product_id), mapping);
    }
    return [...merged.values()];
  });

  const products = rows.map((row) => {
    const quantity = Number(row.quantity ?? 0);
    const costPrice = Number(row.cost_price ?? 0);
    const cogs = quantity * costPrice;
    const incomeReceived = Number(row.income_received ?? 0);
    const adSpend = Number(row.ad_spend ?? 0);
    const netProfit = incomeReceived - cogs - adSpend;
    const grossSales = Number(row.gross_sales ?? 0);
    const adSales = Number(row.ad_sales ?? 0);
    return {
      productId: row.product_id,
      productName: row.product_name,
      sku: row.sku,
      quantity,
      grossSales,
      incomeReceived,
      fees: Number(row.fees ?? 0),
      adSpend,
      impressions: Number(row.impressions ?? 0),
      clicks: Number(row.clicks ?? 0),
      adOrders: Number(row.ad_orders ?? 0),
      adSales,
      costPrice,
      cogs,
      netProfit,
      margin: incomeReceived ? netProfit / incomeReceived : 0,
      roas: adSpend ? adSales / adSpend : 0,
    };
  });

  const totals = products.reduce((acc, item) => {
    for (const key of ["quantity", "grossSales", "incomeReceived", "fees", "adSpend", "impressions", "clicks", "adOrders", "adSales", "cogs", "netProfit"]) {
      acc[key] += Number(item[key] ?? 0);
    }
    return acc;
  }, {
    quantity: 0,
    grossSales: 0,
    incomeReceived: 0,
    fees: 0,
    adSpend: 0,
    impressions: 0,
    clicks: 0,
    adOrders: 0,
    adSales: 0,
    cogs: 0,
    netProfit: 0,
  });

  totals.margin = totals.incomeReceived ? totals.netProfit / totals.incomeReceived : 0;
  totals.roas = totals.adSpend ? totals.adSales / totals.adSpend : 0;
  totals.ctr = totals.impressions ? totals.clicks / totals.impressions : 0;

  const monthly = await all(
    `SELECT period,
      SUM(gross_sales) gross_sales,
      SUM(income_received) income_received,
      SUM(fees) fees,
      SUM(quantity * COALESCE(pm.cost_price, 0)) cogs
    FROM product_sales ps
    LEFT JOIN product_mappings pm
      ON pm.store_id = ps.store_id AND pm.product_id = ps.product_id
    WHERE ps.store_id = ? AND period BETWEEN ? AND ?
    GROUP BY period
    ORDER BY period`,
    [storeId, range.start, range.end],
  );

  const monthlyAds = await all(
    `SELECT period, SUM(ad_spend) ad_spend, SUM(ad_sales) ad_sales
    FROM ad_stats
    WHERE store_id = ? AND period BETWEEN ? AND ?
    GROUP BY period
    ORDER BY period`,
    [storeId, range.start, range.end],
  );
  const adsByPeriod = new Map(monthlyAds.map((row) => [row.period, row]));

  const trend = monthly.map((row) => {
    const ads = adsByPeriod.get(row.period) ?? {};
    const grossSales = Number(row.gross_sales ?? 0);
    const incomeReceived = Number(row.income_received ?? 0);
    const adSpend = Number(ads.ad_spend ?? 0);
    const cogs = Number(row.cogs ?? 0);
    return {
      period: row.period,
      grossSales,
      incomeReceived,
      adSpend,
      adSales: Number(ads.ad_sales ?? 0),
      cogs,
      netProfit: incomeReceived - adSpend - cogs,
    };
  });

  const imports = await all(
    "SELECT period, kind, filename, row_count, uploaded_at FROM imports WHERE store_id = ? AND period BETWEEN ? AND ? ORDER BY period DESC, kind",
    [storeId, range.start, range.end],
  );

  const statusStats = await all(
    `SELECT period, status, gross_sales, total_orders, canceled_orders, returned_orders, buyers, visitors
    FROM order_status_stats
    WHERE store_id = ? AND period BETWEEN ? AND ?
    ORDER BY period, status`,
    [storeId, range.start, range.end],
  );

  const store = await get("SELECT * FROM stores WHERE id = ?", [storeId]);
  return { store, range, totals, products, trend, imports, statusStats };
}
