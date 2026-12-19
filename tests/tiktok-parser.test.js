import assert from "node:assert/strict";
import test from "node:test";
import XLSX from "xlsx";
import { parseTikTokFiles } from "../lib-tiktok-parser.js";

function workbookFile(sheets) {
  const workbook = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), name);
  }
  return { buffer: XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) };
}

test("TikTok parser reconciles settlement and allocates multi-SKU orders", () => {
  const income = workbookFile({
    "Detail pesanan": [
      [
        "ID Pesanan/Penyesuaian", "Jenis transaksi", "Jumlah penyelesaian pembayaran",
        "Total Pendapatan", "Total Biaya", "Biaya komisi platform",
        "Biaya layanan cashback bonus", "Komisi dinamis", "Biaya pemrosesan pesanan",
      ],
      ["1001", "Pesanan", 80, 100, -20, -10, -4, -5, -1],
      ["1002", "Pesanan", 180, 200, -20, -10, -4, -5, -1],
      ["9999", "Pesanan", 50, 60, -10, -5, -2, -2, -1],
    ],
  });
  const orders = workbookFile({
    OrderSKUList: [
      [
        "Order ID", "Order Status", "SKU ID", "Seller SKU", "Product Name", "Variation",
        "Quantity", "Sku Quantity of return", "SKU Subtotal After Discount", "Order Amount",
        "Purchase Channel",
      ],
      ["description", "description", "description", "description", "description"],
      ["1001", "Selesai", "p1", "B0001", "Produk Satu", "M", 1, 0, 100, 110, "TikTok"],
      ["1002", "Selesai", "p2", "B0002", "Produk Dua", "L", 2, 0, 150, 220, "TikTok"],
      ["1002", "Selesai", "p3", "B0003", "Produk Tiga", "M", 1, 0, 50, 220, "TikTok"],
      ["2000", "Dibatalkan", "p4", "B0004", "Produk Empat", "S", 1, 1, 70, 75, "TikTok"],
    ],
  });

  const result = parseTikTokFiles(income, orders);
  const products = new Map(result.reconciled.products.map((item) => [item.sellerSku, item]));
  assert.equal(result.income.totals.incomeReceived, 310);
  assert.equal(result.reconciled.summary.matchedOrders, 2);
  assert.equal(result.reconciled.summary.unmatchedOrders, 1);
  assert.equal(result.reconciled.summary.unmatchedIncome, 50);
  assert.equal(result.reconciled.summary.totalOrders, 3);
  assert.equal(result.reconciled.summary.completedOrders, 2);
  assert.equal(result.reconciled.summary.canceledOrders, 1);
  assert.equal(result.reconciled.summary.returnedUnits, 1);
  assert.equal(products.get("B0001").incomeReceived, 80);
  assert.equal(products.get("B0002").incomeReceived, 135);
  assert.equal(products.get("B0003").incomeReceived, 45);
  assert.equal(products.get("B0002").quantity, 2);
  assert.equal([...products.values()].reduce((sum, item) => sum + item.incomeReceived, 0), 260);
});
