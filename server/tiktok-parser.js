import XLSX from "xlsx";

function normalizeKey(value) {
  return String(value ?? "").toLowerCase().replace(/\s+/g, " ").trim();
}

function parseNumber(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value == null || value === "") return 0;
  const normalized = String(value)
    .replace(/rp|idr/gi, "")
    .replace(/\s/g, "")
    .replace(/\.(?=\d{3}(\D|$))/g, "")
    .replace(/,/g, ".");
  const match = normalized.match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : 0;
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

function sheetRows(workbook, sheetName) {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return [];
  const cells = Object.keys(sheet).filter((address) => !address.startsWith("!"));
  if (cells.length) {
    const range = cells.reduce((current, address) => {
      const cell = XLSX.utils.decode_cell(address);
      current.s.r = Math.min(current.s.r, cell.r);
      current.s.c = Math.min(current.s.c, cell.c);
      current.e.r = Math.max(current.e.r, cell.r);
      current.e.c = Math.max(current.e.c, cell.c);
      return current;
    }, { s: { r: Infinity, c: Infinity }, e: { r: 0, c: 0 } });
    sheet["!ref"] = XLSX.utils.encode_range(range);
  }
  return XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: "",
    raw: false,
    blankrows: false,
  }).filter((row) => row.some((cell) => String(cell).trim() !== ""));
}

function rowsFromHeader(rawRows, requiredHeaders) {
  const required = requiredHeaders.map(normalizeKey);
  const headerIndex = rawRows.findIndex((row) => {
    const keys = row.map(normalizeKey);
    return required.every((header) => keys.includes(header));
  });
  if (headerIndex === -1) return { headers: [], rows: [] };
  const headers = uniqueHeaders(rawRows[headerIndex]);
  const rows = rawRows.slice(headerIndex + 1).map((row) => (
    Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ""]))
  ));
  return { headers, rows };
}

function requireColumns(headers, columns, label) {
  const available = new Set(headers.map(normalizeKey));
  const missing = columns.filter((column) => !available.has(normalizeKey(column)));
  if (missing.length) throw new Error(`${label} tidak memiliki kolom wajib: ${missing.join(", ")}.`);
}

function readWorkbook(file) {
  return XLSX.read(file.buffer, { type: "buffer", raw: false, cellDates: false });
}

export function parseTikTokIncome(file) {
  const workbook = readWorkbook(file);
  const sourceSheet = workbook.SheetNames.includes("Detail pesanan")
    ? "Detail pesanan"
    : workbook.SheetNames[0];
  const parsed = rowsFromHeader(sheetRows(workbook, sourceSheet), [
    "ID Pesanan/Penyesuaian",
    "Jumlah penyelesaian pembayaran",
    "Total Pendapatan",
    "Total Biaya",
  ]);
  requireColumns(parsed.headers, [
    "ID Pesanan/Penyesuaian",
    "Jumlah penyelesaian pembayaran",
    "Total Pendapatan",
    "Total Biaya",
  ], "File Income TikTok");

  const rows = parsed.rows.filter((row) => /^\d+$/.test(String(row["ID Pesanan/Penyesuaian"] ?? "").trim()));
  if (!rows.length) throw new Error("File Income TikTok tidak berisi detail pesanan yang dapat dibaca.");

  const orders = new Map();
  const feeColumns = [
    "Biaya komisi platform",
    "Biaya layanan cashback bonus",
    "Komisi dinamis",
    "Biaya pemrosesan pesanan",
    "Biaya iklan GMV Max",
  ];
  const feeBreakdown = Object.fromEntries(feeColumns.map((column) => [column, 0]));

  for (const row of rows) {
    const orderId = String(row["ID Pesanan/Penyesuaian"]).trim();
    const current = orders.get(orderId) ?? {
      orderId,
      grossSales: 0,
      incomeReceived: 0,
      fees: 0,
      rawRows: [],
    };
    current.grossSales += parseNumber(row["Total Pendapatan"]);
    current.incomeReceived += parseNumber(row["Jumlah penyelesaian pembayaran"]);
    current.fees += Math.abs(parseNumber(row["Total Biaya"]));
    current.rawRows.push(row);
    orders.set(orderId, current);
    for (const column of feeColumns) feeBreakdown[column] += Math.abs(parseNumber(row[column]));
  }

  const totals = [...orders.values()].reduce((acc, order) => {
    acc.grossSales += order.grossSales;
    acc.incomeReceived += order.incomeReceived;
    acc.fees += order.fees;
    return acc;
  }, { grossSales: 0, incomeReceived: 0, fees: 0 });

  return {
    sourceSheet,
    headers: parsed.headers,
    rows,
    orders,
    totals,
    feeBreakdown,
  };
}

export function parseTikTokOrders(file) {
  const workbook = readWorkbook(file);
  const sourceSheet = workbook.SheetNames.includes("OrderSKUList")
    ? "OrderSKUList"
    : workbook.SheetNames[0];
  const parsed = rowsFromHeader(sheetRows(workbook, sourceSheet), [
    "Order ID",
    "Order Status",
    "Seller SKU",
    "Product Name",
    "Quantity",
  ]);
  requireColumns(parsed.headers, [
    "Order ID",
    "Order Status",
    "Seller SKU",
    "Product Name",
    "Quantity",
    "SKU Subtotal After Discount",
  ], "File Semua Pesanan TikTok");

  const rows = parsed.rows.filter((row) => /^\d+$/.test(String(row["Order ID"] ?? "").trim()));
  if (!rows.length) throw new Error("File Semua Pesanan TikTok tidak berisi pesanan yang dapat dibaca.");

  const orders = new Map();
  for (const row of rows) {
    const orderId = String(row["Order ID"]).trim();
    const sellerSku = String(row["Seller SKU"] || row["SKU ID"] || "").trim();
    if (!sellerSku) continue;
    const current = orders.get(orderId) ?? {
      orderId,
      status: String(row["Order Status"] || "Tanpa Status").trim(),
      orderAmount: parseNumber(row["Order Amount"]),
      purchaseChannel: String(row["Purchase Channel"] || "TikTok").trim(),
      lines: [],
    };
    current.lines.push({
      sellerSku,
      platformSkuId: String(row["SKU ID"] || "").trim(),
      productName: String(row["Product Name"] || sellerSku).trim(),
      variation: String(row.Variation || "").trim(),
      quantity: Math.round(parseNumber(row.Quantity)),
      returnedQuantity: Math.round(parseNumber(row["Sku Quantity of return"])),
      subtotalAfterDiscount: parseNumber(row["SKU Subtotal After Discount"]),
      rawRow: row,
    });
    orders.set(orderId, current);
  }

  const statusMap = new Map();
  for (const order of orders.values()) {
    const current = statusMap.get(order.status) ?? {
      status: order.status,
      totalOrders: 0,
      grossSales: 0,
      quantity: 0,
      returnedUnits: 0,
    };
    current.totalOrders += 1;
    current.grossSales += order.orderAmount;
    current.quantity += order.lines.reduce((sum, line) => sum + line.quantity, 0);
    current.returnedUnits += order.lines.reduce((sum, line) => sum + line.returnedQuantity, 0);
    statusMap.set(order.status, current);
  }

  return {
    sourceSheet,
    headers: parsed.headers,
    rows,
    orders,
    statusRows: [...statusMap.values()],
  };
}

function allocateInteger(total, lines, weights) {
  let allocated = 0;
  return lines.map((line, index) => {
    if (index === lines.length - 1) return total - allocated;
    const value = Math.round(total * weights[index]);
    allocated += value;
    return value;
  });
}

export function reconcileTikTokFiles(income, orders) {
  const grouped = new Map();
  const unmatchedOrders = [];
  let matchedOrders = 0;

  for (const incomeOrder of income.orders.values()) {
    const order = orders.orders.get(incomeOrder.orderId);
    if (!order?.lines.length) {
      unmatchedOrders.push(incomeOrder);
      continue;
    }
    matchedOrders += 1;
    const positiveWeights = order.lines.map((line) => Math.max(0, line.subtotalAfterDiscount));
    const totalWeight = positiveWeights.reduce((sum, value) => sum + value, 0);
    const weights = positiveWeights.map((value) => (
      totalWeight ? value / totalWeight : 1 / order.lines.length
    ));
    const grossAllocations = allocateInteger(Math.round(incomeOrder.grossSales), order.lines, weights);
    const incomeAllocations = allocateInteger(Math.round(incomeOrder.incomeReceived), order.lines, weights);
    const feeAllocations = allocateInteger(Math.round(incomeOrder.fees), order.lines, weights);

    order.lines.forEach((line, index) => {
      const normalizedSku = line.sellerSku.toLowerCase();
      const current = grouped.get(normalizedSku) ?? {
        productId: `tiktok:${normalizedSku}`,
        sellerSku: line.sellerSku,
        productName: line.productName,
        quantity: 0,
        grossSales: 0,
        incomeReceived: 0,
        fees: 0,
        rawRows: [],
      };
      current.productName = current.productName || line.productName;
      current.quantity += Math.max(0, line.quantity - line.returnedQuantity);
      current.grossSales += grossAllocations[index];
      current.incomeReceived += incomeAllocations[index];
      current.fees += feeAllocations[index];
      current.rawRows.push({
        orderId: incomeOrder.orderId,
        allocatedGrossSales: grossAllocations[index],
        allocatedIncome: incomeAllocations[index],
        allocatedFees: feeAllocations[index],
        incomeRows: incomeOrder.rawRows,
        orderRow: line.rawRow,
      });
      grouped.set(normalizedSku, current);
    });
  }

  const completedOrders = orders.statusRows
    .filter((row) => normalizeKey(row.status) === "selesai")
    .reduce((sum, row) => sum + row.totalOrders, 0);
  const canceledOrders = orders.statusRows
    .filter((row) => normalizeKey(row.status) === "dibatalkan")
    .reduce((sum, row) => sum + row.totalOrders, 0);
  const returnedUnits = orders.statusRows.reduce((sum, row) => sum + row.returnedUnits, 0);

  return {
    products: [...grouped.values()],
    statusRows: orders.statusRows,
    summary: {
      ...income.totals,
      incomeOrders: income.orders.size,
      matchedOrders,
      unmatchedOrders: unmatchedOrders.length,
      unmatchedIncome: unmatchedOrders.reduce((sum, order) => sum + order.incomeReceived, 0),
      totalOrders: orders.orders.size,
      completedOrders,
      canceledOrders,
      returnedUnits,
      feeBreakdown: income.feeBreakdown,
    },
  };
}

export function parseTikTokFiles(incomeFile, ordersFile) {
  const income = parseTikTokIncome(incomeFile);
  const orders = parseTikTokOrders(ordersFile);
  return {
    income,
    orders,
    reconciled: reconcileTikTokFiles(income, orders),
  };
}
