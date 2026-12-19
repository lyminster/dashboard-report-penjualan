import { all, get } from "./lib-db.js";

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

function rowsByStore(rows) {
  return new Map(rows.map((row) => [String(row.store_id), row]));
}

export function composeAnnualSummary({ year, stores, shopeeSales, shopeeAds, tiktokSummaries, tiktokSales }) {
  const shopeeSalesByStore = rowsByStore(shopeeSales);
  const shopeeAdsByStore = rowsByStore(shopeeAds);
  const tiktokSummariesByStore = rowsByStore(tiktokSummaries);
  const tiktokSalesByStore = rowsByStore(tiktokSales);

  const rows = stores.map((store) => {
    const storeKey = String(store.id);
    const shopeeSalesRow = shopeeSalesByStore.get(storeKey) ?? {};
    const shopeeAdsRow = shopeeAdsByStore.get(storeKey) ?? {};
    const tiktokSummaryRow = tiktokSummariesByStore.get(storeKey) ?? {};
    const tiktokSalesRow = tiktokSalesByStore.get(storeKey) ?? {};
    const shopeeIncome = Number(shopeeSalesRow.income_received ?? 0);
    const shopeeCogs = Number(shopeeSalesRow.cogs ?? 0);
    const shopeeAdSpend = Number(shopeeAdsRow.ad_spend ?? 0);
    const shopeeNetProfit = shopeeIncome - shopeeCogs - shopeeAdSpend;
    const tiktokIncome = Number(tiktokSummaryRow.income_received ?? 0);
    const tiktokCogs = Number(tiktokSalesRow.cogs ?? 0);
    const tiktokNetProfit = tiktokIncome - tiktokCogs;
    const shopeeMissingCosts = Number(shopeeSalesRow.missing_costs ?? 0);
    const tiktokMissingCosts = Number(tiktokSalesRow.missing_costs ?? 0);
    const tiktokUnmatchedOrders = Number(tiktokSummaryRow.unmatched_orders ?? 0);
    const issues = [];
    if (shopeeMissingCosts) issues.push(`${shopeeMissingCosts} SKU Shopee tanpa modal`);
    if (tiktokMissingCosts) issues.push(`${tiktokMissingCosts} SKU TikTok tanpa modal`);
    if (tiktokUnmatchedOrders) issues.push(`${tiktokUnmatchedOrders} settlement TikTok belum cocok`);

    return {
      storeId: Number(store.id),
      storeName: store.name,
      shopee: {
        incomeReceived: shopeeIncome,
        adSpend: shopeeAdSpend,
        cogs: shopeeCogs,
        netProfit: shopeeNetProfit,
        missingCosts: shopeeMissingCosts,
      },
      tiktok: {
        incomeReceived: tiktokIncome,
        cogs: tiktokCogs,
        netProfit: tiktokNetProfit,
        missingCosts: tiktokMissingCosts,
        unmatchedOrders: tiktokUnmatchedOrders,
        unmatchedIncome: Number(tiktokSummaryRow.unmatched_income ?? 0),
      },
      totalNetProfit: shopeeNetProfit + tiktokNetProfit,
      complete: issues.length === 0,
      issues,
    };
  }).sort((a, b) => b.totalNetProfit - a.totalNetProfit || a.storeName.localeCompare(b.storeName));

  const totals = rows.reduce((acc, row) => {
    acc.shopeeCogs += row.shopee.cogs;
    acc.shopeeNetProfit += row.shopee.netProfit;
    acc.tiktokCogs += row.tiktok.cogs;
    acc.tiktokNetProfit += row.tiktok.netProfit;
    acc.netProfit += row.totalNetProfit;
    acc.incompleteStores += row.complete ? 0 : 1;
    return acc;
  }, {
    shopeeCogs: 0,
    shopeeNetProfit: 0,
    tiktokCogs: 0,
    tiktokNetProfit: 0,
    netProfit: 0,
    incompleteStores: 0,
  });

  return { year: Number(year), rows, totals };
}

export async function buildAnnualSummary({ year }) {
  const range = periodRange({ year, month: "all" });
  const [stores, shopeeSales, shopeeAds, tiktokSummaries, tiktokSales] = await Promise.all([
    all("SELECT id, name FROM stores ORDER BY name"),
    all(
      `SELECT ps.store_id,
        SUM(ps.income_received) income_received,
        SUM(ps.quantity * COALESCE(pm.cost_price, 0)) cogs,
        COUNT(DISTINCT CASE
          WHEN ps.quantity > 0 AND COALESCE(pm.cost_price, 0) = 0 THEN ps.product_id
        END) missing_costs
      FROM product_sales ps
      LEFT JOIN product_mappings pm
        ON pm.store_id = ps.store_id AND pm.product_id = ps.product_id
      WHERE ps.marketplace = 'shopee' AND ps.period BETWEEN ? AND ?
      GROUP BY ps.store_id`,
      [range.start, range.end],
    ),
    all(
      `SELECT store_id, SUM(ad_spend) ad_spend
      FROM ad_stats
      WHERE marketplace = 'shopee' AND period BETWEEN ? AND ?
      GROUP BY store_id`,
      [range.start, range.end],
    ),
    all(
      `SELECT store_id,
        SUM(income_received) income_received,
        SUM(unmatched_orders) unmatched_orders,
        SUM(unmatched_income) unmatched_income
      FROM marketplace_summaries
      WHERE marketplace = 'tiktok' AND period BETWEEN ? AND ?
      GROUP BY store_id`,
      [range.start, range.end],
    ),
    all(
      `SELECT ps.store_id,
        SUM(ps.quantity * COALESCE(pm.cost_price, 0)) cogs,
        COUNT(DISTINCT CASE
          WHEN ps.quantity > 0 AND COALESCE(pm.cost_price, 0) = 0 THEN ps.seller_sku
        END) missing_costs
      FROM product_sales ps
      LEFT JOIN product_mappings pm
        ON pm.store_id = ps.store_id AND LOWER(pm.sku) = LOWER(ps.seller_sku)
      WHERE ps.marketplace = 'tiktok' AND ps.period BETWEEN ? AND ?
      GROUP BY ps.store_id`,
      [range.start, range.end],
    ),
  ]);

  return composeAnnualSummary({ year, stores, shopeeSales, shopeeAds, tiktokSummaries, tiktokSales });
}

export async function buildReport({ storeId, year, month, marketplace = "shopee" }) {
  if (marketplace === "tiktok") return buildTikTokReport({ storeId, year, month });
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
      COALESCE(pm.cost_price, 0) AS cost_price,
      MAX(pm.id) AS mapping_id,
      BOOL_OR(pm.image_base64 IS NOT NULL) AS has_image
    FROM product_sales ps
    FULL OUTER JOIN ad_stats ads
      ON ads.store_id = ps.store_id AND ads.marketplace = ps.marketplace
      AND ads.period = ps.period AND ads.product_id = ps.product_id
    LEFT JOIN product_mappings pm
      ON pm.store_id = COALESCE(ps.store_id, ads.store_id)
      AND pm.product_id = COALESCE(ps.product_id, ads.product_id)
    WHERE COALESCE(ps.store_id, ads.store_id) = ?
      AND COALESCE(ps.marketplace, ads.marketplace) = 'shopee'
      AND COALESCE(ps.period, ads.period) BETWEEN ? AND ?
    GROUP BY COALESCE(ps.product_id, ads.product_id), COALESCE(ps.product_name, ads.product_name), pm.sku, pm.cost_price
    ORDER BY gross_sales DESC`,
    [storeId, range.start, range.end],
  ).catch(async () => {
    const sales = await all(
      `SELECT product_id, product_name,
        SUM(quantity) quantity, SUM(gross_sales) gross_sales, SUM(income_received) income_received, SUM(fees) fees
      FROM product_sales WHERE store_id = ? AND marketplace = 'shopee' AND period BETWEEN ? AND ?
      GROUP BY product_id, product_name`,
      [storeId, range.start, range.end],
    );
    const ads = await all(
      `SELECT product_id, product_name,
        SUM(ad_spend) ad_spend, SUM(impressions) impressions, SUM(clicks) clicks, SUM(orders) ad_orders, SUM(ad_sales) ad_sales
      FROM ad_stats WHERE store_id = ? AND marketplace = 'shopee' AND period BETWEEN ? AND ?
      GROUP BY product_id, product_name`,
      [storeId, range.start, range.end],
    );
    const mappings = await all(
      `SELECT id AS mapping_id, product_id, sku, cost_price,
        (image_base64 IS NOT NULL) AS has_image
       FROM product_mappings WHERE store_id = ?`,
      [storeId],
    );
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
        mapping_id: null,
        has_image: false,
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
      mappingId: row.mapping_id ? Number(row.mapping_id) : null,
      hasImage: row.has_image === true || Number(row.has_image) === 1,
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
    WHERE ps.store_id = ? AND ps.marketplace = 'shopee' AND period BETWEEN ? AND ?
    GROUP BY period
    ORDER BY period`,
    [storeId, range.start, range.end],
  );

  const monthlyAds = await all(
    `SELECT period, SUM(ad_spend) ad_spend, SUM(ad_sales) ad_sales
    FROM ad_stats
    WHERE store_id = ? AND marketplace = 'shopee' AND period BETWEEN ? AND ?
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
    "SELECT period, kind, filename, row_count, uploaded_at FROM imports WHERE store_id = ? AND marketplace = 'shopee' AND period BETWEEN ? AND ? ORDER BY period DESC, kind",
    [storeId, range.start, range.end],
  );

  const statusRows = await all(
    `SELECT period, status, gross_sales, total_orders, canceled_orders, returned_orders, buyers, visitors
    FROM order_status_stats
    WHERE store_id = ? AND marketplace = 'shopee' AND period BETWEEN ? AND ?
    ORDER BY period, status`,
    [storeId, range.start, range.end],
  );
  const statusStats = statusRows.map((row) => ({
    ...row,
    status: String(row.status).replace(/^tiktok:/i, ""),
  }));

  const store = await get("SELECT * FROM stores WHERE id = ?", [storeId]);
  return { marketplace: "shopee", store, range, totals, products, trend, imports, statusStats };
}

async function buildTikTokReport({ storeId, year, month }) {
  const range = periodRange({ year, month });
  const rows = await all(
    `SELECT
      ps.product_id,
      ps.product_name,
      ps.seller_sku,
      SUM(ps.quantity) quantity,
      SUM(ps.gross_sales) gross_sales,
      SUM(ps.income_received) income_received,
      SUM(ps.fees) fees,
      COALESCE(MAX(pm.cost_price), 0) cost_price,
      MAX(pm.id) mapping_id,
      BOOL_OR(pm.image_base64 IS NOT NULL) has_image
    FROM product_sales ps
    LEFT JOIN product_mappings pm
      ON pm.store_id = ps.store_id AND LOWER(pm.sku) = LOWER(ps.seller_sku)
    WHERE ps.store_id = ? AND ps.marketplace = 'tiktok' AND ps.period BETWEEN ? AND ?
    GROUP BY ps.product_id, ps.product_name, ps.seller_sku
    ORDER BY quantity DESC, income_received DESC`,
    [storeId, range.start, range.end],
  );

  const products = rows.map((row) => {
    const quantity = Number(row.quantity ?? 0);
    const costPrice = Number(row.cost_price ?? 0);
    const cogs = quantity * costPrice;
    const incomeReceived = Number(row.income_received ?? 0);
    const netProfit = incomeReceived - cogs;
    return {
      productId: row.product_id,
      productName: row.product_name,
      sku: row.seller_sku,
      mappingId: row.mapping_id ? Number(row.mapping_id) : null,
      hasImage: row.has_image === true || Number(row.has_image) === 1,
      quantity,
      grossSales: Number(row.gross_sales ?? 0),
      incomeReceived,
      fees: Number(row.fees ?? 0),
      adSpend: 0,
      costPrice,
      cogs,
      netProfit,
      margin: incomeReceived ? netProfit / incomeReceived : 0,
    };
  });

  const summaryRows = await all(
    `SELECT * FROM marketplace_summaries
    WHERE store_id = ? AND marketplace = 'tiktok' AND period BETWEEN ? AND ?
    ORDER BY period`,
    [storeId, range.start, range.end],
  );
  const summaryTotals = summaryRows.reduce((acc, row) => {
    for (const key of [
      "gross_sales", "income_received", "fees", "income_orders", "matched_orders",
      "unmatched_orders", "unmatched_income", "total_orders", "completed_orders",
      "canceled_orders", "returned_units",
    ]) acc[key] += Number(row[key] ?? 0);
    const feeBreakdown = JSON.parse(row.fee_breakdown_json || "{}");
    for (const [name, value] of Object.entries(feeBreakdown)) {
      acc.feeBreakdown[name] = (acc.feeBreakdown[name] ?? 0) + Number(value ?? 0);
    }
    return acc;
  }, {
    gross_sales: 0,
    income_received: 0,
    fees: 0,
    income_orders: 0,
    matched_orders: 0,
    unmatched_orders: 0,
    unmatched_income: 0,
    total_orders: 0,
    completed_orders: 0,
    canceled_orders: 0,
    returned_units: 0,
    feeBreakdown: {},
  });
  const productTotals = products.reduce((acc, product) => {
    acc.quantity += product.quantity;
    acc.cogs += product.cogs;
    acc.allocatedIncome += product.incomeReceived;
    return acc;
  }, { quantity: 0, cogs: 0, allocatedIncome: 0 });
  const netProfit = summaryTotals.income_received - productTotals.cogs;
  const totals = {
    quantity: productTotals.quantity,
    grossSales: summaryTotals.gross_sales,
    incomeReceived: summaryTotals.income_received,
    fees: summaryTotals.fees,
    adSpend: 0,
    cogs: productTotals.cogs,
    netProfit,
    margin: summaryTotals.income_received ? netProfit / summaryTotals.income_received : 0,
    allocatedIncome: productTotals.allocatedIncome,
    unmatchedIncome: summaryTotals.unmatched_income,
  };

  const cogsRows = await all(
    `SELECT ps.period, SUM(ps.quantity * COALESCE(pm.cost_price, 0)) cogs
    FROM product_sales ps
    LEFT JOIN product_mappings pm
      ON pm.store_id = ps.store_id AND LOWER(pm.sku) = LOWER(ps.seller_sku)
    WHERE ps.store_id = ? AND ps.marketplace = 'tiktok' AND ps.period BETWEEN ? AND ?
    GROUP BY ps.period`,
    [storeId, range.start, range.end],
  );
  const cogsByPeriod = new Map(cogsRows.map((row) => [row.period, Number(row.cogs ?? 0)]));
  const trend = summaryRows.map((row) => {
    const cogs = cogsByPeriod.get(row.period) ?? 0;
    const incomeReceived = Number(row.income_received ?? 0);
    return {
      period: row.period,
      grossSales: Number(row.gross_sales ?? 0),
      incomeReceived,
      fees: Number(row.fees ?? 0),
      cogs,
      netProfit: incomeReceived - cogs,
    };
  });

  const imports = await all(
    `SELECT period, kind, filename, row_count, uploaded_at FROM imports
    WHERE store_id = ? AND marketplace = 'tiktok' AND period BETWEEN ? AND ?
    ORDER BY period DESC, kind`,
    [storeId, range.start, range.end],
  );
  const tiktokStatusRows = await all(
    `SELECT period, status, gross_sales, total_orders, canceled_orders, returned_orders, buyers, visitors
    FROM order_status_stats
    WHERE store_id = ? AND marketplace = 'tiktok' AND period BETWEEN ? AND ?
    ORDER BY period, status`,
    [storeId, range.start, range.end],
  );
  const statusStats = tiktokStatusRows.map((row) => ({
    ...row,
    status: String(row.status).replace(/^tiktok:/i, ""),
  }));
  const reconciliation = summaryRows.map((row) => ({
    period: row.period,
    incomeOrders: Number(row.income_orders ?? 0),
    matchedOrders: Number(row.matched_orders ?? 0),
    unmatchedOrders: Number(row.unmatched_orders ?? 0),
    unmatchedIncome: Number(row.unmatched_income ?? 0),
  }));
  const feeBreakdown = Object.entries(summaryTotals.feeBreakdown)
    .map(([name, value]) => ({ name, value }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);
  const store = await get("SELECT * FROM stores WHERE id = ?", [storeId]);

  return {
    marketplace: "tiktok",
    store,
    range,
    totals,
    products,
    trend,
    imports,
    statusStats,
    reconciliation,
    feeBreakdown,
    orderSummary: {
      totalOrders: summaryTotals.total_orders,
      completedOrders: summaryTotals.completed_orders,
      canceledOrders: summaryTotals.canceled_orders,
      returnedUnits: summaryTotals.returned_units,
    },
  };
}
