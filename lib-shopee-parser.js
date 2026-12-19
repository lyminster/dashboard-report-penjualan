import * as XLSX from "xlsx";

const UNALLOCATED_ADS_PRODUCT_ID = "__UNALLOCATED_ADS__";

const aliases = {
  productId: ["id produk", "produk id", "product id", "item id", "id barang", "kode produk"],
  productName: ["nama produk", "product name", "nama barang", "nama iklan", "produk", "item name"],
  quantity: ["produk terjual", "terjual langsung", "jumlah", "qty", "quantity", "unit terjual", "total produk terjual"],
  grossSales: ["omzet penjualan", "penjualan idr", "total penjualan idr", "omzet", "penjualan", "total penjualan", "sales", "gross sales", "subtotal produk", "harga produk"],
  income: ["income", "penghasilan", "total penghasilan", "dana dilepas", "jumlah dilepas", "total dilepas", "amount released", "settlement amount"],
  fees: ["biaya", "fee", "admin", "biaya admin", "komisi", "service fee"],
  adSpend: ["biaya iklan", "pengeluaran", "spend", "ad spend", "jumlah biaya", "biaya"],
  impressions: ["impression", "impresi", "tayangan", "dilihat"],
  clicks: ["click", "klik", "jumlah klik"],
  orders: ["konversi", "pesanan", "order", "jumlah pesanan", "orders"],
  adSales: ["omzet penjualan", "penjualan dari iklan", "gmv", "omzet iklan", "sales from ads", "produk terjual dari iklan"],
};

function normalizeKey(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[()]/g, "")
    .trim();
}

function parseNumber(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value == null || value === "") return 0;
  const normalized = String(value)
    .replace(/rp/gi, "")
    .replace(/idr/gi, "")
    .replace(/%/g, "")
    .replace(/\s/g, "")
    .replace(/\.(?=\d{3}(\D|$))/g, "")
    .replace(/,/g, ".");
  const match = normalized.match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

function sheetRows(workbook, sheetName = workbook.SheetNames[0]) {
  return XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
    header: 1,
    defval: "",
    raw: false,
    blankrows: false,
  }).filter((row) => row.some((cell) => String(cell).trim() !== ""));
}

function uniqueHeaders(headers) {
  const seen = new Map();
  return headers.map((header, index) => {
    const base = String(header || `Kolom ${index + 1}`).trim();
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count ? `${base} (${count + 1})` : base;
  });
}

function rowsFromHeader(rawRows, matcher) {
  const headerIndex = rawRows.findIndex(matcher);
  if (headerIndex === -1) return [];
  const headers = uniqueHeaders(rawRows[headerIndex]);
  return rawRows.slice(headerIndex + 1)
    .filter((row) => row.some((cell) => String(cell).trim() !== ""))
    .map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ""])));
}

function findValue(row, field) {
  const normalizedRow = Object.fromEntries(
    Object.entries(row).map(([key, value]) => [normalizeKey(key), value]),
  );
  for (const alias of aliases[field] ?? []) {
    const exact = normalizedRow[normalizeKey(alias)];
    if (exact !== undefined) return exact;
  }
  const keys = Object.keys(normalizedRow);
  const fuzzy = keys.find((key) => (aliases[field] ?? []).some((alias) => key.includes(normalizeKey(alias))));
  return fuzzy ? normalizedRow[fuzzy] : undefined;
}

function readRows(file) {
  const workbook = XLSX.read(file.buffer, { type: "array", raw: false });
  const rawRows = sheetRows(workbook);
  const detected = rowsFromHeader(rawRows, (row) => row.some((cell) => normalizeKey(cell) === "kode produk"));
  if (detected.length) return detected;
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  return XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false })
    .filter((row) => Object.values(row).some((value) => String(value).trim() !== ""));
}

function groupByProduct(rows, kind) {
  const grouped = new Map();
  for (const row of rows) {
    const detectedProductId = String(findValue(row, "productId") ?? "").trim();
    const isUnallocated = kind === "ads" && (!detectedProductId || detectedProductId === "-");
    const productId = isUnallocated
      ? UNALLOCATED_ADS_PRODUCT_ID
      : detectedProductId || String(findValue(row, "productName") ?? "UNKNOWN").trim();
    const sourceName = String(findValue(row, "productName") ?? productId).trim();
    const productName = isUnallocated ? "Iklan Toko (tanpa ID Produk)" : sourceName;
    const current = grouped.get(productId) ?? {
      productId,
      productName,
      isUnallocated,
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

    current.productName = current.productName || productName;

    if (kind === "ads") {
      current.adSpend += parseNumber(findValue(row, "adSpend"));
      current.impressions += Math.round(parseNumber(findValue(row, "impressions")));
      current.clicks += Math.round(parseNumber(findValue(row, "clicks")));
      current.orders += Math.round(parseNumber(findValue(row, "orders")));
      current.adSales += parseNumber(findValue(row, "adSales"));
    } else {
      current.quantity += Math.round(parseNumber(findValue(row, "quantity")));
      current.grossSales += parseNumber(findValue(row, "grossSales"));
      current.incomeReceived += parseNumber(findValue(row, "income"));
      current.fees += parseNumber(findValue(row, "fees"));
    }

    grouped.set(productId, current);
  }
  return [...grouped.values()];
}

export function parseShopeeFile(file, kind) {
  if (kind === "income") return parseIncomeFile(file);
  if (kind === "stats") return parseStatsFile(file);
  const rows = readRows(file);
  return {
    rows,
    products: groupByProduct(rows, kind),
    headers: rows[0] ? Object.keys(rows[0]) : [],
  };
}

function parseStatsFile(file) {
  const workbook = XLSX.read(file.buffer, { type: "array", raw: false });
  const statusRows = [
    ["Pesanan Dibuat", "Pesanan Dibuat"],
    ["Pesanan Siap Dikirim", "Pesanan Siap Dikirim"],
    ["Pesanan Dibayar", "Pesanan Dibayar"],
  ].flatMap(([sheetName, status]) => {
    if (!workbook.SheetNames.includes(sheetName)) return [];
    const rows = sheetRows(workbook, sheetName);
    if (rows.length < 2) return [];
    const headers = uniqueHeaders(rows[0]);
    const summary = Object.fromEntries(headers.map((header, index) => [header, rows[1][index] ?? ""]));
    return [{
      status,
      grossSales: parseNumber(summary["Total Penjualan (IDR)"]),
      totalOrders: parseNumber(summary["Total Pesanan"]),
      canceledOrders: parseNumber(summary["Pesanan Dibatalkan"]),
      returnedOrders: parseNumber(summary["Pesanan Dikembalikan"]),
      buyers: parseNumber(summary["Pembeli"]),
      visitors: parseNumber(summary["Total Pengunjung"]),
      raw: summary,
    }];
  });
  const sheetName = workbook.SheetNames.find((name) => (
    normalizeKey(name).includes("dibayar") && normalizeKey(name).includes("kontribusi")
  )) ?? workbook.SheetNames.find((name) => normalizeKey(name).includes("kontribusi")) ?? workbook.SheetNames[0];
  const rawRows = sheetRows(workbook, sheetName);
  const headerIndex = rawRows.findIndex((row) => (
    normalizeKey(row[0]) === "kode produk" && normalizeKey(row[2]).includes("status produk")
  ));
  if (headerIndex === -1) {
    return { rows: [], products: [], headers: [], statusRows, summary: { sourceSheet: sheetName } };
  }
  const headers = rawRows[headerIndex];
  const rows = rawRows.slice(headerIndex + 1)
    .filter((row) => /^\d+$/.test(String(row[0] ?? "").trim()))
    .map((row) => Object.fromEntries(uniqueHeaders(headers).map((header, index) => [header, row[index] ?? ""])));

  const productRows = rawRows.slice(headerIndex + 1)
    .filter((row) => /^\d+$/.test(String(row[0] ?? "").trim()))
    .map((row) => ({
      productId: String(row[0]).trim(),
      productName: String(row[1] ?? row[0]).trim(),
      quantity: Math.round(parseNumber(row[8])),
      grossSales: parseNumber(row[4]),
      incomeReceived: 0,
      fees: 0,
    }));
  const grouped = new Map();
  for (const product of productRows) {
    const current = grouped.get(product.productId) ?? {
      ...product,
      quantity: 0,
      grossSales: 0,
      incomeReceived: 0,
      fees: 0,
    };
    current.productName = current.productName || product.productName;
    current.quantity += product.quantity;
    current.grossSales += product.grossSales;
    grouped.set(product.productId, current);
  }
  const products = [...grouped.values()];

  return {
    rows,
    products,
    headers: uniqueHeaders(headers),
    statusRows,
    summary: { sourceSheet: sheetName },
  };
}

function parseIncomeFile(file) {
  const workbook = XLSX.read(file.buffer, { type: "array", raw: false });
  const summaryRows = workbook.SheetNames.includes("Summary") ? sheetRows(workbook, "Summary") : [];
  const legacyIncomeRows = workbook.SheetNames.includes("Income")
    ? rowsFromHeader(sheetRows(workbook, "Income"), (row) => normalizeKey(row[0]) === "no." && row.some((cell) => normalizeKey(cell) === "total penghasilan"))
    : [];
  const releasedRows = workbook.SheetNames.includes("Penghasilan")
    ? rowsFromHeader(sheetRows(workbook, "Penghasilan"), (row) => (
      row.some((cell) => normalizeKey(cell) === "no. pesanan")
      && row.some((cell) => normalizeKey(cell) === "lihat berdasarkan")
      && row.some((cell) => normalizeKey(cell) === "harga produk")
    ))
    : [];
  const usesReleasedFormat = releasedRows.length > 0;
  const productSheetNames = [
    "Order Processing Fee",
    "Seller Fee",
    ...workbook.SheetNames,
  ].filter((sheetName, index, self) => workbook.SheetNames.includes(sheetName) && self.indexOf(sheetName) === index);
  let productSourceSheet = usesReleasedFormat ? "Penghasilan" : "";
  let orderProductRows = usesReleasedFormat ? releasedRows : [];
  if (!usesReleasedFormat) {
    for (const sheetName of productSheetNames) {
      const rows = rowsFromHeader(sheetRows(workbook, sheetName), (row) => (
        row.some((cell) => normalizeKey(cell) === "no. pesanan")
        && row.some((cell) => normalizeKey(cell) === "id produk")
      ));
      if (rows.length) {
        productSourceSheet = sheetName;
        orderProductRows = rows;
        break;
      }
    }
  }

  const findSummaryValue = (label) => {
    const row = summaryRows.find((item) => item.some((cell) => normalizeKey(cell) === normalizeKey(label)));
    if (!row) return 0;
    return parseNumber([...row].reverse().find((cell) => String(cell).trim() !== "" && normalizeKey(cell) !== normalizeKey(label)));
  };

  const totalReleased = findSummaryValue("3. Total yang Dilepas");
  const totalIncome = findSummaryValue("1. Total Pendapatan");
  const totalExpense = Math.abs(findSummaryValue("2. Total Pengeluaran"));
  const orderMetrics = new Map();
  if (usesReleasedFormat) {
    for (const row of releasedRows) {
      if (normalizeKey(row["Lihat berdasarkan"]) !== "order") continue;
      const orderNo = String(row["No. Pesanan"] ?? "").trim();
      if (!orderNo) continue;
      const entries = Object.entries(row);
      const start = entries.findIndex(([key]) => normalizeKey(key) === "harga produk");
      const end = entries.findIndex(([key]) => normalizeKey(key) === "pph 22");
      const income = start >= 0 && end >= start
        ? entries.slice(start, end + 1).reduce((sum, [, value]) => sum + parseNumber(value), 0)
        : 0;
      const current = orderMetrics.get(orderNo) ?? { income: 0, grossSales: 0 };
      current.income += income;
      current.grossSales += parseNumber(row["Harga Produk"])
        + parseNumber(row["Jumlah Pengembalian Dana ke Pembeli"]);
      orderMetrics.set(orderNo, current);
    }
  } else {
    for (const row of legacyIncomeRows) {
      const orderNo = String(row["No. Pesanan"] ?? "").trim();
      if (!orderNo) continue;
      const netSales = parseNumber(row["Harga Asli Produk"])
        + parseNumber(row["Total Diskon Produk"])
        + parseNumber(row["Jumlah Pengembalian Dana ke Pembeli"]);
      orderMetrics.set(orderNo, {
        income: parseNumber(row["Total Penghasilan"]),
        grossSales: netSales,
      });
    }
  }
  const rowIncome = [...orderMetrics.values()].reduce((sum, item) => sum + item.income, 0);

  const productsByOrder = new Map();
  for (const row of orderProductRows) {
    const viewBy = normalizeKey(row["Lihat berdasarkan"]);
    const orderNo = String(row["No. Pesanan"] ?? "").trim();
    const productId = String(row["ID Produk"] ?? "").trim();
    if (row["Lihat berdasarkan"] !== undefined && viewBy && viewBy !== "sku") continue;
    if (!orderNo || !productId || productId === "-") continue;
    const productName = String(row["Nama Produk"] ?? productId).trim();
    const processingFee = parseNumber(row["Biaya Proses Pesanan per Produk (Prorata harga produk tiap pesanan)"])
      || parseNumber(row["Biaya Proses Pesanan"]);
    const productGrossSales = usesReleasedFormat
      ? parseNumber(row["Harga Produk"]) + parseNumber(row["Jumlah Pengembalian Dana ke Pembeli"])
      : 0;
    const current = productsByOrder.get(orderNo) ?? [];
    current.push({
      productId,
      productName,
      processingFee: Math.abs(processingFee),
      allocationWeight: Math.abs(processingFee) || Math.abs(productGrossSales),
      quantity: usesReleasedFormat && productGrossSales <= 0 ? 0 : 1,
    });
    productsByOrder.set(orderNo, current);
  }

  const groupedProducts = new Map();
  for (const [orderNo, products] of productsByOrder.entries()) {
    const metrics = orderMetrics.get(orderNo) ?? { income: 0, grossSales: 0 };
    const totalOrderIncome = Math.round(metrics.income);
    const totalOrderGrossSales = Math.round(metrics.grossSales);
    const totalWeight = products.reduce((sum, product) => sum + product.allocationWeight, 0);
    let allocatedIncome = 0;
    let allocatedGrossSales = 0;
    products.forEach((product, index) => {
      const isLast = index === products.length - 1;
      const ratio = totalWeight ? product.allocationWeight / totalWeight : 1 / products.length;
      const incomeReceived = isLast
        ? totalOrderIncome - allocatedIncome
        : Math.round(totalOrderIncome * ratio);
      const grossSales = isLast
        ? totalOrderGrossSales - allocatedGrossSales
        : Math.round(totalOrderGrossSales * ratio);
      allocatedIncome += incomeReceived;
      allocatedGrossSales += grossSales;

      const current = groupedProducts.get(product.productId) ?? {
        productId: product.productId,
        productName: product.productName,
        quantity: 0,
        grossSales: 0,
        incomeReceived: 0,
        fees: 0,
      };
      current.productName = current.productName || product.productName;
      current.quantity += product.quantity;
      current.grossSales += grossSales;
      current.incomeReceived += incomeReceived;
      current.fees += product.processingFee;
      groupedProducts.set(product.productId, current);
    });
  }

  return {
    rows: usesReleasedFormat
      ? releasedRows.map((row) => ({ sourceSheet: "Penghasilan", ...row }))
      : [
        ...legacyIncomeRows.map((row) => ({ sourceSheet: "Income", ...row })),
        ...orderProductRows.map((row) => ({ sourceSheet: productSourceSheet, ...row })),
      ],
    products: [...groupedProducts.values()],
    headers: usesReleasedFormat
      ? Object.keys(releasedRows[0] ?? {})
      : Object.keys(legacyIncomeRows[0] ?? {}),
    summary: {
      sourceSheet: "Summary",
      totalReleased: totalReleased || rowIncome,
      totalIncome,
      totalExpense,
      rowIncome,
      productRows: orderProductRows.length,
      productSourceSheet,
      format: usesReleasedFormat ? "released-order-sku" : "legacy-income-fee",
    },
  };
}
