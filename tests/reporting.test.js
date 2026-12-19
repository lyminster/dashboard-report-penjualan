import assert from "node:assert/strict";
import test from "node:test";
import { composeAnnualSummary } from "../lib-reporting.js";

test("annual summary includes every store and totals both marketplaces", () => {
  const report = composeAnnualSummary({
    year: 2026,
    stores: [
      { id: 1, name: "Tamai" },
      { id: 2, name: "Tacuan" },
      { id: 3, name: "Toko Kosong" },
    ],
    shopeeSales: [
      { store_id: 1, income_received: 1000, cogs: 400, missing_costs: 0 },
      { store_id: 2, income_received: 100, cogs: 200, missing_costs: 1 },
    ],
    shopeeAds: [
      { store_id: 1, ad_spend: 100 },
      { store_id: 2, ad_spend: 50 },
    ],
    tiktokSummaries: [
      { store_id: 1, income_received: 800, unmatched_orders: 0, unmatched_income: 0 },
      { store_id: 2, income_received: 200, unmatched_orders: 1, unmatched_income: 80 },
    ],
    tiktokSales: [
      { store_id: 1, cogs: 300, missing_costs: 0 },
      { store_id: 2, cogs: 250, missing_costs: 1 },
    ],
  });

  assert.equal(report.year, 2026);
  assert.deepEqual(report.rows.map((row) => row.storeName), ["Tamai", "Toko Kosong", "Tacuan"]);
  assert.equal(report.rows[0].shopee.netProfit, 500);
  assert.equal(report.rows[0].tiktok.netProfit, 500);
  assert.equal(report.rows[0].totalNetProfit, 1000);
  assert.equal(report.rows[1].totalNetProfit, 0);
  assert.equal(report.rows[1].complete, true);
  assert.equal(report.rows[2].shopee.netProfit, -150);
  assert.equal(report.rows[2].tiktok.netProfit, -50);
  assert.equal(report.rows[2].totalNetProfit, -200);
  assert.equal(report.rows[2].complete, false);
  assert.deepEqual(report.rows[2].issues, [
    "1 SKU Shopee tanpa modal",
    "1 SKU TikTok tanpa modal",
    "1 settlement TikTok belum cocok",
  ]);
  assert.deepEqual(report.totals, {
    shopeeCogs: 600,
    shopeeNetProfit: 350,
    tiktokCogs: 550,
    tiktokNetProfit: 450,
    netProfit: 800,
    incompleteStores: 1,
  });
});
