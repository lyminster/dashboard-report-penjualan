import assert from "node:assert/strict";
import test from "node:test";
import XLSX from "xlsx";
import { parseShopeeFile } from "../lib-shopee-parser.js";

function workbookFile(sheets) {
  const workbook = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), name);
  }
  return { buffer: XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) };
}

function productTotals(result) {
  return result.products.reduce((totals, product) => ({
    quantity: totals.quantity + product.quantity,
    grossSales: totals.grossSales + product.grossSales,
    incomeReceived: totals.incomeReceived + product.incomeReceived,
  }), { quantity: 0, grossSales: 0, incomeReceived: 0 });
}

test("Shopee income parser keeps supporting the legacy Income and fee sheets", () => {
  const file = workbookFile({
    Summary: [
      ["1. Total Pendapatan", "", "", 280],
      ["2. Total Pengeluaran", "", "", -50],
      ["3. Total yang Dilepas", "", "", 230],
    ],
    Income: [
      ["No.", "No. Pesanan", "Harga Asli Produk", "Total Diskon Produk", "Jumlah Pengembalian Dana ke Pembeli", "Total Penghasilan"],
      [1, "A", 200, -20, 0, 150],
      [2, "B", 100, 0, 0, 80],
    ],
    "Order Processing Fee": [
      ["No.", "No. Pesanan", "ID Produk", "Nama Produk", "Biaya Proses Pesanan per Produk (Prorata harga produk tiap pesanan)"],
      [1, "A", "P1", "Produk Satu", -10],
      [2, "A", "P2", "Produk Dua", -20],
      [3, "B", "P1", "Produk Satu", -10],
    ],
  });

  const result = parseShopeeFile(file, "income");

  assert.equal(result.summary.format, "legacy-income-fee");
  assert.equal(result.summary.totalReleased, 230);
  assert.deepEqual(productTotals(result), {
    quantity: 3,
    grossSales: 280,
    incomeReceived: 230,
  });
});

test("Shopee income parser reconciles the new Penghasilan Order and Sku format", () => {
  const headers = [
    "No.", "Lihat berdasarkan", "No. Pesanan", "ID Produk", "Nama Produk",
    "Harga Produk", "Jumlah Pengembalian Dana ke Pembeli", "Biaya Administrasi",
    "Biaya Proses Pesanan", "PPh 22",
  ];
  const file = workbookFile({
    Summary: [
      ["1. Total Pendapatan", "", "", 300],
      ["2. Total Pengeluaran", "", "", -80],
      ["3. Total yang Dilepas", "", "", 220],
    ],
    Penghasilan: [
      headers,
      [1, "Order", "A", "-", "-", 300, 0, -60, -20, 0],
      [2, "Sku", "A", "P1", "Produk Satu", 100, 0, -20, -5, 0],
      [3, "Sku", "A", "P1", "Produk Satu", 100, 0, -20, -5, 0],
      [4, "Sku", "A", "P2", "Produk Dua", 100, 0, -20, -5, 0],
      [5, "Order", "B", "-", "-", 125, -125, 0, 0, 0],
      [6, "Sku", "B", "P3", "Produk Refund", 0, -125, 0, 0, 0],
    ],
  });

  const result = parseShopeeFile(file, "income");

  assert.equal(result.summary.format, "released-order-sku");
  assert.equal(result.summary.rowIncome, 220);
  assert.equal(result.rows.length, 6);
  assert.deepEqual(productTotals(result), {
    quantity: 3,
    grossSales: 300,
    incomeReceived: 220,
  });
  assert.equal(result.products.find((product) => product.productId === "P3")?.quantity, 0);
});

test("Shopee ads parser keeps shop-level GMV Max spend without creating a fake product ID", () => {
  const csv = [
    "Kode Produk,Nama Iklan,Dilihat,Jumlah Klik,Konversi,Omzet Penjualan,Biaya",
    "-,Grup GMV Max,1000,50,5,500000,100000",
    "P1,Produk Satu,500,20,2,200000,50000",
  ].join("\n");

  const result = parseShopeeFile({ buffer: Buffer.from(csv) }, "ads");
  const unallocated = result.products.find((product) => product.isUnallocated);

  assert.equal(result.products.reduce((sum, product) => sum + product.adSpend, 0), 150000);
  assert.equal(unallocated?.productId, "__UNALLOCATED_ADS__");
  assert.equal(unallocated?.productName, "Iklan Toko (tanpa ID Produk)");
});
