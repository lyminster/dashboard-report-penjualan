"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Banknote,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Database,
  FileSpreadsheet,
  ImagePlus,
  LineChart,
  Megaphone,
  Music2,
  Package,
  PackageSearch,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShoppingBag,
  Store,
  TrendingUp,
  Trash2,
  Upload,
  WalletCards,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

async function readApiResponse(response) {
  const text = await response.text();
  let payload = null;

  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      if (!response.ok) throw new Error(`Server gagal memproses permintaan (${response.status}).`);
      throw new Error("Server mengembalikan respons yang tidak valid.");
    }
  }

  if (!response.ok) {
    throw new Error(payload?.error || `Server gagal memproses permintaan (${response.status}).`);
  }
  if (payload === null) throw new Error("Server tidak mengembalikan data.");
  return payload;
}

const api = {
  async get(path) {
    const response = await fetch(`/api${path}`);
    return readApiResponse(response);
  },
  async post(path, body) {
    const response = await fetch(`/api${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return readApiResponse(response);
  },
  async put(path, body) {
    const response = await fetch(`/api${path}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return readApiResponse(response);
  },
};

const months = [
  ["1", "Januari"],
  ["2", "Februari"],
  ["3", "Maret"],
  ["4", "April"],
  ["5", "Mei"],
  ["6", "Juni"],
  ["7", "Juli"],
  ["8", "Agustus"],
  ["9", "September"],
  ["10", "Oktober"],
  ["11", "November"],
  ["12", "Desember"],
];

const years = Array.from({ length: 11 }, (_, index) => String(2026 + index));
const monthOptions = months.map(([value, label]) => ({ value, label }));
const reportMonthOptions = [...monthOptions, { value: "all", label: "Full Tahun" }];
const yearOptions = years.map((value) => ({ value, label: value }));
const productPageSize = 10;
const mappingPageSize = 15;
const maxProductImageBytes = 5 * 1024 * 1024;
const maxProductImageDataLength = 450_000;
const marketplaces = [
  { value: "shopee", label: "Shopee", icon: ShoppingBag },
  { value: "tiktok", label: "TikTok Shop", icon: Music2 },
];

const uploadKindLabels = {
  ads: "ADS",
  income: "INCOME",
  stats: "STATS",
  tiktok_income: "INCOME / SETTLEMENT",
  tiktok_orders: "SEMUA PESANAN",
};

const feeLabels = {
  "Biaya komisi platform": "Komisi platform",
  "Biaya layanan cashback bonus": "Cashback bonus",
  "Komisi dinamis": "Komisi dinamis",
  "Biaya pemrosesan pesanan": "Pemrosesan pesanan",
  "Biaya iklan GMV Max": "Iklan GMV Max",
};

function currency(value) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value ?? 0));
}

function number(value) {
  return new Intl.NumberFormat("id-ID").format(Number(value ?? 0));
}

function amountInput(value) {
  const numeric = Number(String(value ?? "").replace(/\D/g, ""));
  return numeric ? new Intl.NumberFormat("id-ID").format(numeric) : "";
}

function parseAmountInput(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits ? Number(digits) : 0;
}

function fileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Gambar tidak dapat dibaca."));
    reader.readAsDataURL(file);
  });
}

function loadBrowserImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Format gambar tidak dapat diproses."));
    image.src = source;
  });
}

async function optimizeProductImage(file) {
  if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Pilih gambar berformat JPG, PNG, atau WebP.");
  }
  if (file.size > maxProductImageBytes) throw new Error("Ukuran gambar maksimal 5 MB.");

  const source = await fileAsDataUrl(file);
  const image = await loadBrowserImage(source);
  const maxSide = 640;
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  let quality = 0.82;
  let result = canvas.toDataURL("image/jpeg", quality);
  while (result.length > maxProductImageDataLength && quality > 0.42) {
    quality -= 0.1;
    result = canvas.toDataURL("image/jpeg", quality);
  }
  if (result.length > maxProductImageDataLength) {
    throw new Error("Gambar masih terlalu besar. Pilih gambar dengan resolusi lebih kecil.");
  }
  return result;
}

function percent(value) {
  return `${(Number(value ?? 0) * 100).toFixed(1)}%`;
}

function compact(value) {
  return new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 }).format(Number(value ?? 0));
}

function periodMonthLabel(period) {
  const monthValue = String(Number(String(period).slice(5, 7)));
  return months.find(([value]) => value === monthValue)?.[1] ?? period;
}

function uniquePeriods(items) {
  return [...new Set(items.map((item) => item.period).filter(Boolean))].sort();
}

function SelectControl({ icon, value, onChange, options, ariaLabel, disabled = false, className = "" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const selected = options.find((option) => String(option.value) === String(value));

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (!ref.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div className={`select-control ${disabled ? "disabled" : ""} ${open ? "open" : ""} ${className}`.trim()} ref={ref}>
      <button
        type="button"
        className="select-button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        {icon}
        <span>{selected?.label ?? "Pilih"}</span>
        <ChevronDown size={16} className="select-chevron" />
      </button>
      {open && (
        <div className="select-menu" role="listbox" aria-label={ariaLabel}>
          {options.map((option) => {
            const active = String(option.value) === String(value);
            return (
              <button
                type="button"
                role="option"
                aria-selected={active}
                className={active ? "active" : ""}
                key={option.value}
                onClick={() => {
                  onChange(String(option.value));
                  setOpen(false);
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [activeView, setActiveView] = useState("dashboard");
  const [marketplace, setMarketplace] = useState("shopee");
  const [stores, setStores] = useState([]);
  const [storeId, setStoreId] = useState("");
  const [year, setYear] = useState("2026");
  const [month, setMonth] = useState("1");
  const [report, setReport] = useState(null);
  const [annualReport, setAnnualReport] = useState(null);
  const [mappings, setMappings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [firstStoreName, setFirstStoreName] = useState("");
  const [firstStoreBusy, setFirstStoreBusy] = useState(false);

  async function loadStores() {
    const rows = await api.get("/stores");
    setStores(rows);
    setStoreId((current) => {
      if (rows.some((store) => String(store.id) === String(current))) return current;
      return rows[0]?.id?.toString() || "";
    });
  }

  async function refresh() {
    if (!storeId) {
      setReport(null);
      setMappings([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const [nextReport, nextMappings] = await Promise.all([
        api.get(`/report?storeId=${storeId}&year=${year}&month=${month}&marketplace=${marketplace}`),
        activeView === "sku" ? api.get(`/mappings?storeId=${storeId}`) : Promise.resolve(null),
      ]);
      setReport(nextReport);
      if (nextMappings) setMappings(nextMappings);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function refreshAnnual() {
    setLoading(true);
    setError("");
    try {
      setAnnualReport(await api.get(`/annual-summary?year=${year}`));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function createFirstStore(event) {
    event.preventDefault();
    const name = firstStoreName.trim();
    if (!name) {
      setError("Nama toko wajib diisi.");
      return;
    }

    setFirstStoreBusy(true);
    setError("");
    try {
      const store = await api.post("/stores", { name });
      setFirstStoreName("");
      await loadStores();
      setStoreId(String(store.id));
      setNotice(`Toko ${store.name} berhasil dibuat.`);
      setTimeout(() => setNotice(""), 4200);
    } catch (err) {
      setError(err.message);
    } finally {
      setFirstStoreBusy(false);
    }
  }

  useEffect(() => {
    loadStores().catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (activeView === "annual") refreshAnnual();
    else refresh();
  }, [activeView, storeId, year, month, marketplace]);

  const selectedStore = stores.find((store) => String(store.id) === String(storeId));
  const currentLabel = month === "all"
    ? `Full Tahun ${year}`
    : `${months.find(([value]) => value === month)?.[1]} ${year}`;
  const pageTitle = activeView === "annual"
    ? "Laporan Tahunan Semua Toko"
    : activeView === "dashboard"
      ? (marketplace === "tiktok" ? "Dashboard TikTok Shop" : "Dashboard Shopee")
      : activeView === "upload"
        ? `Upload Data ${marketplace === "tiktok" ? "TikTok Shop" : "Shopee"}`
        : "Mapping Produk & Harga";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><BarChart3 size={20} /></div>
          <div>
            <strong>SalesPilot</strong>
            <span>Commerce Analytics</span>
          </div>
        </div>
        <div className="marketplace-switcher" aria-label="Pilih marketplace">
          <span>MARKETPLACE</span>
          {marketplaces.map((item) => {
            const Icon = item.icon;
            return (
              <button
                type="button"
                className={marketplace === item.value ? `active ${item.value}` : item.value}
                key={item.value}
                onClick={() => setMarketplace(item.value)}
              >
                <Icon size={18} /> {item.label}
              </button>
            );
          })}
        </div>
        <nav className="nav-list">
          <span className="nav-label">NAVIGASI</span>
          <button className={activeView === "dashboard" ? "active" : ""} onClick={() => setActiveView("dashboard")}>
            <LineChart size={18} /> Dashboard
          </button>
          <button className={activeView === "upload" ? "active" : ""} onClick={() => setActiveView("upload")}>
            <Upload size={18} /> Upload Data
          </button>
          <button className={activeView === "sku" ? "active" : ""} onClick={() => setActiveView("sku")}>
            <PackageSearch size={18} /> Produk & Harga
          </button>
          <button className={activeView === "annual" ? "active" : ""} onClick={() => setActiveView("annual")}>
            <CalendarRange size={18} /> Laporan Tahunan
          </button>
        </nav>
        <div className="sidebar-foot">
          <Database size={16} />
          <span>Replace otomatis per toko dan periode</span>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div>
            <h1>{pageTitle}</h1>
            <p>{activeView === "annual" ? `Semua toko / ${year}` : `${selectedStore?.name ?? "Toko"} / ${currentLabel}`}</p>
          </div>
          <div className="toolbar">
            {activeView !== "annual" && (
              <>
                <SelectControl
                  icon={<Store size={16} />}
                  value={storeId}
                  onChange={setStoreId}
                  disabled={stores.length === 0}
                  ariaLabel="Pilih toko"
                  options={stores.map((store) => ({ value: String(store.id), label: store.name }))}
                />
                <SelectControl
                  icon={<CalendarDays size={16} />}
                  value={month}
                  onChange={setMonth}
                  ariaLabel="Pilih bulan laporan"
                  options={reportMonthOptions}
                />
              </>
            )}
            <SelectControl
              icon={<CalendarDays size={16} />}
              value={year}
              onChange={setYear}
              ariaLabel="Pilih tahun laporan"
              options={yearOptions}
              className="year-select"
            />
            <button className="icon-button" onClick={activeView === "annual" ? refreshAnnual : refresh} title="Refresh"><RefreshCw size={17} /></button>
          </div>
        </header>

        {error && <div className="alert error">{error}</div>}
        {notice && <div className="alert success">{notice}</div>}

        {activeView === "dashboard" && <Dashboard report={report} loading={loading} marketplace={marketplace} />}
        {activeView === "upload" && (
          <UploadView
            key={marketplace}
            marketplace={marketplace}
            stores={stores}
            storeId={storeId}
            setStoreId={setStoreId}
            year={year}
            setYear={setYear}
            month={month === "all" ? "1" : month}
            setMonth={setMonth}
            onUploaded={(message) => {
              setNotice(message);
              setTimeout(() => setNotice(""), 4200);
              refresh();
            }}
            onStoreCreated={async (store) => {
              await loadStores();
              setStoreId(String(store.id));
            }}
          />
        )}
        {activeView === "sku" && <SkuView mappings={mappings} storeId={storeId} onSaved={refresh} />}
        {activeView === "annual" && <AnnualSummary report={annualReport} loading={loading} />}
        {stores.length === 0 && !loading && (
          <FirstStoreDialog
            value={firstStoreName}
            busy={firstStoreBusy}
            onChange={setFirstStoreName}
            onSubmit={createFirstStore}
          />
        )}
      </main>
    </div>
  );
}

function FirstStoreDialog({ value, busy, onChange, onSubmit }) {
  return (
    <div className="dialog-backdrop" role="presentation">
      <form className="dialog first-store-dialog" role="dialog" aria-modal="true" aria-labelledby="first-store-title" onSubmit={onSubmit}>
        <div className="dialog-icon success"><Store size={22} /></div>
        <h3 id="first-store-title">Buat Toko Pertama</h3>
        <p>Belum ada toko di database. Masukkan nama toko untuk mulai upload dan membaca laporan.</p>
        <input
          className="dialog-input"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Contoh: Tamai"
          autoFocus
        />
        <button className="primary-button dialog-button" disabled={busy}>
          {busy ? "Menyimpan..." : "Buat Toko"}
        </button>
      </form>
    </div>
  );
}

function Dashboard({ report, loading, marketplace }) {
  const totals = report?.totals ?? {};
  const products = report?.products ?? [];
  const isTikTok = marketplace === "tiktok";
  const topProducts = useMemo(() => [...products].sort((a, b) => b.netProfit - a.netProfit).slice(0, 8), [products]);
  const feeBreakdown = useMemo(() => (report?.feeBreakdown ?? []).map((item) => ({
    ...item,
    label: feeLabels[item.name] ?? item.name,
  })), [report?.feeBreakdown]);
  const isYearReport = report?.range?.start !== report?.range?.end;

  if (loading) return <div className="empty-state">Memuat laporan...</div>;

  return (
    <section className="dashboard-grid">
      <div className="kpi-strip">
        <Kpi icon={TrendingUp} title={isTikTok ? "Pendapatan Kotor" : "Omzet"} value={currency(totals.grossSales)} note={isTikTok ? "Sebelum biaya TikTok" : `${number(totals.quantity)} unit`} />
        <Kpi icon={WalletCards} title={isTikTok ? "Dana Diselesaikan" : "Income Diterima"} value={currency(totals.incomeReceived)} note={isTikTok ? "Settlement TikTok" : "Dana dilepas Shopee"} />
        <Kpi icon={Megaphone} tone="coral" title={isTikTok ? "Biaya TikTok" : "Biaya Iklan"} value={currency(isTikTok ? totals.fees : totals.adSpend)} note={isTikTok ? `${number(totals.quantity)} unit teralokasi` : `ROAS ${Number(totals.roas ?? 0).toFixed(2)}x`} />
        <Kpi icon={Package} tone="blue" title="Total Modal" value={currency(totals.cogs)} note="COGS dari SKU & modal" />
        <Kpi icon={Banknote} tone="lime" title="Profit Bersih" value={currency(totals.netProfit)} note={`Margin ${percent(totals.margin)}`} intent={totals.netProfit >= 0 ? "good" : "bad"} />
      </div>

      {isTikTok ? (
        <>
          <StatusPanel items={report?.statusStats ?? []} isYearReport={isYearReport} marketplace="tiktok" />
          <ReconciliationPanel items={report?.reconciliation ?? []} isYearReport={isYearReport} />
        </>
      ) : <ReportActivity report={report} isYearReport={isYearReport} />}

      <div className="panel chart-panel wide">
        <div className="panel-head">
          <div>
            <h2>{isTikTok ? "Tren Pendapatan & Settlement" : "Tren Penjualan"}</h2>
            <p>{isTikTok ? "Pendapatan kotor, dana diselesaikan, biaya, dan profit bersih." : "Omzet, income diterima, iklan, dan profit bersih setelah modal."}</p>
          </div>
        </div>
        <div className="chart-wrap">
          <ResponsiveContainer>
            <AreaChart data={report?.trend ?? []}>
              <defs>
                <linearGradient id="income" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="5%" stopColor="#0f766e" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#0f766e" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="period" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={compact} tick={{ fontSize: 12 }} />
              <Tooltip formatter={(value) => currency(value)} />
              <Legend />
              {isTikTok && <Area type="monotone" dataKey="grossSales" name="Pendapatan kotor" stroke="#0f766e" fill="url(#income)" strokeWidth={2} />}
              <Area type="monotone" dataKey="incomeReceived" name={isTikTok ? "Settlement" : "Income"} stroke={isTikTok ? "#111827" : "#0f766e"} fill={isTikTok ? "#f3f4f6" : "url(#income)"} strokeWidth={2} />
              <Area type="monotone" dataKey={isTikTok ? "fees" : "adSpend"} name={isTikTok ? "Biaya TikTok" : "Iklan"} stroke="#d97706" fill="#fef3c7" strokeWidth={2} />
              <Area type="monotone" dataKey="netProfit" name="Profit bersih" stroke="#2563eb" fill="#dbeafe" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="panel chart-panel">
        <div className="panel-head">
          <div>
            <h2>{isTikTok ? "Komponen Biaya TikTok" : "Profit Produk Teratas"}</h2>
            <p>{isTikTok ? "Potongan yang membentuk selisih pendapatan dan settlement." : "Berdasarkan SKU dan modal yang sudah diisi."}</p>
          </div>
        </div>
        <div className="chart-wrap small">
          <ResponsiveContainer>
            <BarChart data={isTikTok ? feeBreakdown : topProducts} layout={isTikTok ? "vertical" : "horizontal"}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              {isTikTok ? <XAxis type="number" tickFormatter={compact} tick={{ fontSize: 11 }} /> : <XAxis dataKey="sku" tick={{ fontSize: 11 }} />}
              {isTikTok ? <YAxis type="category" dataKey="label" width={120} tick={{ fontSize: 11 }} /> : <YAxis tickFormatter={compact} tick={{ fontSize: 12 }} />}
              <Tooltip formatter={(value) => currency(value)} />
              <Bar dataKey={isTikTok ? "value" : "netProfit"} name={isTikTok ? "Biaya" : "Profit"} fill="#0f766e" radius={isTikTok ? [0, 4, 4, 0] : [4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="panel wide-table">
        <div className="panel-head">
          <div>
            <h2>{isTikTok ? "Profit per Seller SKU" : "Profit per Produk"}</h2>
            <p>{products.length ? `${products.length} produk terdeteksi dari upload.` : "Belum ada data untuk periode ini."}</p>
          </div>
        </div>
        <ProductTable products={products} marketplace={marketplace} />
      </div>
      {isTikTok && <UploadStatusPanel items={report?.imports ?? []} isYearReport={isYearReport} className="wide-table" />}
    </section>
  );
}

function AnnualSummary({ report, loading }) {
  const rows = report?.rows ?? [];
  const totals = report?.totals ?? {};
  const chartData = useMemo(() => rows.map((row) => ({
    store: row.storeName,
    Shopee: row.shopee.netProfit,
    TikTok: row.tiktok.netProfit,
  })), [rows]);

  if (loading) return <div className="empty-state">Memuat laporan tahunan...</div>;

  return (
    <section className="annual-grid">
      <div className="annual-kpi-strip">
        <Kpi
          icon={ShoppingBag}
          tone="coral"
          title="Profit Bersih Shopee"
          value={currency(totals.shopeeNetProfit)}
          note={`${number(rows.length)} toko`}
          intent={totals.shopeeNetProfit >= 0 ? "good" : "bad"}
        />
        <Kpi
          icon={Music2}
          title="Profit Bersih TikTok"
          value={currency(totals.tiktokNetProfit)}
          note={`${number(rows.length)} toko`}
          intent={totals.tiktokNetProfit >= 0 ? "good" : "bad"}
        />
        <Kpi
          icon={Banknote}
          tone="lime"
          title="Total Profit Bersih"
          value={currency(totals.netProfit)}
          note={totals.incompleteStores ? `${number(totals.incompleteStores)} toko perlu diperiksa` : "Semua data lengkap"}
          intent={totals.netProfit >= 0 ? "good" : "bad"}
        />
      </div>

      <div className="panel annual-chart-panel">
        <div className="panel-head">
          <div>
            <h2>Perbandingan Profit per Toko</h2>
            <p>Profit bersih Shopee dan TikTok untuk tahun {report?.year}.</p>
          </div>
        </div>
        <div className="chart-wrap annual-chart">
          <ResponsiveContainer>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="store" tick={{ fontSize: 11 }} interval={0} />
              <YAxis tickFormatter={compact} tick={{ fontSize: 12 }} />
              <Tooltip formatter={(value) => currency(value)} />
              <Legend />
              <ReferenceLine y={0} stroke="#9ca3af" />
              <Bar dataKey="Shopee" fill="#ea580c" radius={[4, 4, 0, 0]} />
              <Bar dataKey="TikTok" fill="#0f766e" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="panel annual-table-panel">
        <div className="panel-head">
          <div>
            <h2>Ringkasan Semua Toko</h2>
            <p>Diurutkan berdasarkan total profit bersih terbesar.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="annual-table">
            <thead>
              <tr>
                <th>Toko</th>
                <th>Modal Shopee</th>
                <th>Profit Shopee</th>
                <th>Modal TikTok</th>
                <th>Profit TikTok</th>
                <th>Total Profit</th>
                <th>Kelengkapan</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan="7" className="empty-cell">Belum ada toko untuk ditampilkan.</td></tr>
              )}
              {rows.map((row) => (
                <tr key={row.storeId}>
                  <td><strong>{row.storeName}</strong></td>
                  <td>{currency(row.shopee.cogs)}</td>
                  <td className={row.shopee.netProfit >= 0 ? "positive" : "negative"}>{currency(row.shopee.netProfit)}</td>
                  <td>{currency(row.tiktok.cogs)}</td>
                  <td className={row.tiktok.netProfit >= 0 ? "positive" : "negative"}>{currency(row.tiktok.netProfit)}</td>
                  <td className={`annual-total-cell ${row.totalNetProfit >= 0 ? "positive" : "negative"}`}>{currency(row.totalNetProfit)}</td>
                  <td>
                    {row.complete ? (
                      <span className="tag complete">Lengkap</span>
                    ) : (
                      <div className="annual-issues">
                        <span className="tag warn">Perlu diperiksa</span>
                        {row.issues.map((issue) => <span key={issue}>{issue}</span>)}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr>
                  <td><strong>GRAND TOTAL</strong></td>
                  <td>{currency(totals.shopeeCogs)}</td>
                  <td className={totals.shopeeNetProfit >= 0 ? "positive" : "negative"}>{currency(totals.shopeeNetProfit)}</td>
                  <td>{currency(totals.tiktokCogs)}</td>
                  <td className={totals.tiktokNetProfit >= 0 ? "positive" : "negative"}>{currency(totals.tiktokNetProfit)}</td>
                  <td className={`grand-total ${totals.netProfit >= 0 ? "positive" : "negative"}`}>{currency(totals.netProfit)}</td>
                  <td>{totals.incompleteStores ? `${number(totals.incompleteStores)} toko perlu diperiksa` : "Semua lengkap"}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </section>
  );
}

function ReportActivity({ report, isYearReport }) {
  return (
    <>
      <StatusPanel items={report?.statusStats ?? []} isYearReport={isYearReport} marketplace="shopee" />
      <UploadStatusPanel items={report?.imports ?? []} isYearReport={isYearReport} />
    </>
  );
}

function MonthTabs({ periods, activePeriod, onChange }) {
  return (
    <div className="month-tabs" role="tablist" aria-label="Pilih bulan">
      {periods.map((period) => (
        <button
          type="button"
          className={period === activePeriod ? "active" : ""}
          key={period}
          onClick={() => onChange(period)}
        >
          {periodMonthLabel(period)}
        </button>
      ))}
    </div>
  );
}

function StatusPanel({ items, isYearReport = false, marketplace = "shopee" }) {
  const periods = useMemo(() => uniquePeriods(items), [items]);
  const [activePeriod, setActivePeriod] = useState("");
  const selectedPeriod = periods.includes(activePeriod) ? activePeriod : periods[0] ?? "";
  const visibleItems = isYearReport && selectedPeriod ? items.filter((item) => item.period === selectedPeriod) : items;
  const completedOrders = visibleItems
    .filter((item) => String(item.status).toLowerCase() === "selesai")
    .reduce((sum, item) => sum + Number(item.total_orders ?? 0), 0);
  const canceledOrders = visibleItems
    .filter((item) => String(item.status).toLowerCase() === "dibatalkan")
    .reduce((sum, item) => sum + Number(item.total_orders ?? 0), 0);
  const returnedUnits = visibleItems.reduce((sum, item) => sum + Number(item.returned_orders ?? 0), 0);

  useEffect(() => {
    if (isYearReport && periods.length && !periods.includes(activePeriod)) setActivePeriod(periods[0]);
  }, [activePeriod, isYearReport, periods]);

  return (
      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>{marketplace === "tiktok" ? "Status Pesanan TikTok" : "Status Transaksi Shopee"}</h2>
            <p>{marketplace === "tiktok" ? "Ringkasan order unik dari file Semua Pesanan." : "Ringkasan dari file Shop Stats, bukan dasar cash profit."}</p>
          </div>
        </div>
        {isYearReport && periods.length > 0 && (
          <MonthTabs periods={periods} activePeriod={selectedPeriod} onChange={setActivePeriod} />
        )}
        {marketplace === "tiktok" && visibleItems.length > 0 ? (
          <div className="tiktok-status-grid">
            <div><strong>{number(completedOrders)}</strong><span>Selesai</span></div>
            <div><strong>{number(canceledOrders)}</strong><span>Dibatalkan</span></div>
            <div><strong>{number(returnedUnits)}</strong><span>Unit return/cancel</span></div>
          </div>
        ) : (
          <div className="status-list">
            {visibleItems.length === 0 && <span className="muted">Belum ada status transaksi.</span>}
            {visibleItems.map((item) => (
              <div className="status-row" key={`${item.period}-${item.status}`}>
                <div>
                  <strong>{item.status}</strong>
                  <span>{item.period}</span>
                </div>
                <div>
                  <strong>{number(item.total_orders)}</strong>
                  <span>pesanan</span>
                </div>
                <div>
                  <strong>{currency(item.gross_sales)}</strong>
                  <span>nilai status</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
  );
}

function ReconciliationPanel({ items, isYearReport = false }) {
  const periods = useMemo(() => uniquePeriods(items), [items]);
  const [activePeriod, setActivePeriod] = useState("");
  const selectedPeriod = periods.includes(activePeriod) ? activePeriod : periods[0] ?? "";
  const visibleItems = isYearReport && selectedPeriod ? items.filter((item) => item.period === selectedPeriod) : items;
  const totals = visibleItems.reduce((acc, item) => {
    acc.incomeOrders += Number(item.incomeOrders ?? 0);
    acc.matchedOrders += Number(item.matchedOrders ?? 0);
    acc.unmatchedOrders += Number(item.unmatchedOrders ?? 0);
    acc.unmatchedIncome += Number(item.unmatchedIncome ?? 0);
    return acc;
  }, { incomeOrders: 0, matchedOrders: 0, unmatchedOrders: 0, unmatchedIncome: 0 });
  const progress = totals.incomeOrders ? Math.min(100, totals.matchedOrders / totals.incomeOrders * 100) : 0;

  useEffect(() => {
    if (isYearReport && periods.length && !periods.includes(activePeriod)) setActivePeriod(periods[0]);
  }, [activePeriod, isYearReport, periods]);

  return (
    <div className="panel reconciliation-panel">
      <div className="panel-head">
        <div>
          <h2>Rekonsiliasi Settlement</h2>
          <p>Kecocokan Order ID antara Income dan Semua Pesanan.</p>
        </div>
      </div>
      {isYearReport && periods.length > 0 && (
        <MonthTabs periods={periods} activePeriod={selectedPeriod} onChange={setActivePeriod} />
      )}
      {totals.incomeOrders === 0 ? <span className="muted">Belum ada settlement untuk periode ini.</span> : (
        <>
          <div className="reconciliation-progress" aria-label={`${progress.toFixed(1)} persen settlement cocok`}>
            <span style={{ width: `${progress}%` }} />
          </div>
          <div className="reconciliation-summary">
            <div>
              <strong>{number(totals.matchedOrders)} dari {number(totals.incomeOrders)}</strong>
              <span>settlement cocok</span>
            </div>
            <div className={totals.unmatchedOrders ? "warning-text" : "positive"}>
              <strong>{number(totals.unmatchedOrders)} pesanan perlu diperiksa</strong>
              <span>{currency(totals.unmatchedIncome)} belum teralokasi ke SKU</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function UploadStatusPanel({ items, isYearReport = false, className = "" }) {
  const periods = useMemo(() => uniquePeriods(items), [items]);
  const [activePeriod, setActivePeriod] = useState("");
  const selectedPeriod = periods.includes(activePeriod) ? activePeriod : periods[0] ?? "";
  const visibleItems = isYearReport && selectedPeriod ? items.filter((item) => item.period === selectedPeriod) : items;

  useEffect(() => {
    if (isYearReport && periods.length && !periods.includes(activePeriod)) setActivePeriod(periods[0]);
  }, [activePeriod, isYearReport, periods]);

  return (
      <div className={`panel ${className}`.trim()}>
        <div className="panel-head">
          <div>
            <h2>Status Upload</h2>
            <p>File terakhir yang menggantikan data periode ini.</p>
          </div>
        </div>
        {isYearReport && periods.length > 0 && (
          <MonthTabs periods={periods} activePeriod={selectedPeriod} onChange={setActivePeriod} />
        )}
        <div className="upload-history">
          {visibleItems.length === 0 && <span className="muted">Belum ada file untuk periode ini.</span>}
          {visibleItems.map((item) => (
            <div className="history-row" key={`${item.period}-${item.kind}`}>
              <FileSpreadsheet size={17} />
              <div>
                <strong>{uploadKindLabels[item.kind] ?? item.kind.toUpperCase()}</strong>
                <span>{item.filename}</span>
              </div>
              <em>{number(item.row_count)} row</em>
            </div>
          ))}
        </div>
      </div>
  );
}

function Kpi({ icon: Icon = Banknote, title, value, note, intent, tone = "teal" }) {
  return (
    <div className={`kpi ${intent ?? ""} tone-${tone}`}>
      <div className="kpi-icon"><Icon size={20} strokeWidth={1.8} /></div>
      <div className="kpi-copy">
        <span>{title}</span>
        <strong>{value}</strong>
        <em>{note}</em>
      </div>
    </div>
  );
}

function ProductTable({ products, marketplace = "shopee" }) {
  const isTikTok = marketplace === "tiktok";
  const [page, setPage] = useState(1);
  const [previewProduct, setPreviewProduct] = useState(null);
  const sortedProducts = useMemo(() => (
    [...products].sort((a, b) => (
      Number(b.quantity ?? 0) - Number(a.quantity ?? 0)
      || Number(b.incomeReceived ?? 0) - Number(a.incomeReceived ?? 0)
      || String(a.productName ?? "").localeCompare(String(b.productName ?? ""))
    ))
  ), [products]);
  const totalPages = Math.max(1, Math.ceil(sortedProducts.length / productPageSize));
  const currentPage = Math.min(page, totalPages);
  const pageProducts = sortedProducts.slice((currentPage - 1) * productPageSize, currentPage * productPageSize);

  useEffect(() => {
    setPage(1);
    setPreviewProduct(null);
  }, [products]);

  useEffect(() => {
    if (!previewProduct) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setPreviewProduct(null);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [previewProduct]);

  return (
    <>
      <div className="table-wrap">
        <table className="product-profit-table">
          <thead>
            <tr>
              <th>Produk</th>
              <th>{isTikTok ? "Seller SKU" : "SKU"}</th>
              <th>Qty</th>
              <th>{isTikTok ? "Settlement" : "Income"}</th>
              <th>{isTikTok ? "Biaya TikTok" : "Iklan"}</th>
              <th>Modal</th>
              <th>Profit Bersih</th>
              <th>Margin</th>
            </tr>
          </thead>
          <tbody>
            {sortedProducts.length === 0 && (
              <tr><td colSpan="8" className="empty-cell">Upload file bulanan untuk melihat laporan.</td></tr>
            )}
            {pageProducts.map((item) => (
              <tr key={item.productId}>
                <td className="product-summary-cell">
                  <div className="product-summary">
                    {item.hasImage && item.mappingId ? (
                      <button
                        type="button"
                        className="product-thumbnail"
                        title="Lihat gambar produk"
                        aria-label={`Lihat gambar ${item.productName || item.productId}`}
                        onClick={() => setPreviewProduct(item)}
                      >
                        <img src={`/api/mappings/${item.mappingId}/image`} alt="" loading="lazy" />
                      </button>
                    ) : (
                      <div className="product-thumbnail placeholder" aria-hidden="true"><Package size={20} /></div>
                    )}
                    <div className="product-summary-copy">
                      <strong>{item.productName || item.productId}</strong>
                      <span>{item.productId}</span>
                    </div>
                  </div>
                </td>
                <td>{item.sku || <span className="tag warn">Belum mapping</span>}</td>
                <td>{number(item.quantity)}</td>
                <td>{currency(item.incomeReceived)}</td>
                <td>{currency(isTikTok ? item.fees : item.adSpend)}</td>
                <td>{currency(item.cogs)}</td>
                <td className={item.netProfit >= 0 ? "positive" : "negative"}>{currency(item.netProfit)}</td>
                <td>{percent(item.margin)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination
        page={currentPage}
        totalPages={totalPages}
        totalItems={sortedProducts.length}
        pageSize={productPageSize}
        onPageChange={setPage}
      />
      {previewProduct && (
        <div className="dialog-backdrop" role="presentation" onMouseDown={() => setPreviewProduct(null)}>
          <div
            className="dialog product-image-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="product-image-dialog-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="product-image-dialog-close"
              title="Tutup"
              aria-label="Tutup preview gambar"
              onClick={() => setPreviewProduct(null)}
            >
              <X size={20} />
            </button>
            <div className="product-image-preview">
              <img
                src={`/api/mappings/${previewProduct.mappingId}/image`}
                alt={previewProduct.productName || `Produk ${previewProduct.productId}`}
              />
            </div>
            <h3 id="product-image-dialog-title">{previewProduct.productName || previewProduct.productId}</h3>
            <p>{previewProduct.sku || previewProduct.productId}</p>
          </div>
        </div>
      )}
    </>
  );
}

function Pagination({ page, totalPages, totalItems, pageSize, onPageChange }) {
  const start = totalItems ? (page - 1) * pageSize + 1 : 0;
  const end = Math.min(page * pageSize, totalItems);

  return (
    <div className="pagination">
      <span>{number(start)}-{number(end)} dari {number(totalItems)}</span>
      <div>
        <button type="button" onClick={() => onPageChange(Math.max(1, page - 1))} disabled={page <= 1} aria-label="Halaman sebelumnya">
          <ChevronLeft size={16} />
        </button>
        <strong>{number(page)} / {number(totalPages)}</strong>
        <button type="button" onClick={() => onPageChange(Math.min(totalPages, page + 1))} disabled={page >= totalPages} aria-label="Halaman berikutnya">
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

function UploadView({ marketplace, stores, storeId, setStoreId, year, setYear, month, setMonth, onUploaded, onStoreCreated }) {
  const [files, setFiles] = useState({});
  const [newStoreName, setNewStoreName] = useState("");
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");
  const isTikTok = marketplace === "tiktok";
  const requiredFiles = isTikTok ? ["income", "orders"] : ["ads", "income", "stats"];

  async function createStore() {
    if (!newStoreName.trim()) return;
    const store = await api.post("/stores", { name: newStoreName });
    setNewStoreName("");
    onStoreCreated(store);
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setLocalError("");
    try {
      const form = new FormData();
      form.append("storeId", storeId);
      form.append("year", year);
      form.append("month", month);
      for (const key of requiredFiles) form.append(key, files[key]);
      const response = await fetch(isTikTok ? "/api/imports/tiktok" : "/api/imports", { method: "POST", body: form });
      const json = await readApiResponse(response);
      setFiles({});
      event.target.reset();
      const reconciliation = isTikTok
        ? ` ${json.reconciliation.matchedOrders} dari ${json.reconciliation.incomeOrders} settlement cocok.`
        : "";
      onUploaded(`Upload ${json.period} berhasil. Data lama periode tersebut sudah diganti.${reconciliation}`);
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="upload-layout">
      <form className="panel upload-form" onSubmit={submit}>
        <div className="panel-head">
          <div>
            <h2>{isTikTok ? "Upload 2 File TikTok Bulanan" : "Upload 3 File Shopee Bulanan"}</h2>
            <p>Jika toko, marketplace, dan periode sudah ada, data lama akan diganti.</p>
          </div>
        </div>
        {localError && <div className="alert error">{localError}</div>}
        <div className="form-grid">
          <SelectControl
            icon={<Store size={16} />}
            value={storeId}
            onChange={setStoreId}
            disabled={stores.length === 0}
            ariaLabel="Pilih toko upload"
            options={stores.map((store) => ({ value: String(store.id), label: store.name }))}
          />
          <SelectControl
            icon={<CalendarDays size={16} />}
            value={month}
            onChange={setMonth}
            ariaLabel="Pilih bulan upload"
            options={monthOptions}
          />
          <SelectControl
            icon={<CalendarDays size={16} />}
            value={year}
            onChange={setYear}
            ariaLabel="Pilih tahun upload"
            options={yearOptions}
            className="year-select"
          />
        </div>

        {isTikTok ? (
          <>
            <FileInput name="income" title="File Income / Settlement TikTok" accept=".xlsx,.xls" files={files} setFiles={setFiles} />
            <FileInput name="orders" title="File Semua Pesanan TikTok" accept=".xlsx,.xls" files={files} setFiles={setFiles} />
          </>
        ) : (
          <>
            <FileInput name="ads" title="File Iklan Shopee" accept=".csv,.xlsx,.xlxs,.xls" files={files} setFiles={setFiles} />
            <FileInput name="income" title="File Income Dilepas" accept=".xlsx,.xlxs,.xls,.csv" files={files} setFiles={setFiles} />
            <FileInput name="stats" title="File Shopee Shop Stats" accept=".xlsx,.xlxs,.xls,.csv" files={files} setFiles={setFiles} />
          </>
        )}

        <button className="primary-button" disabled={busy || requiredFiles.some((key) => !files[key])}>
          <Upload size={18} /> {busy ? "Mengupload..." : "Upload dan Replace Data"}
        </button>
      </form>

      <div className="panel side-form">
        <div className="panel-head">
          <div>
            <h2>Tambah Toko</h2>
            <p>Gunakan toko berbeda untuk laporan terpisah.</p>
          </div>
        </div>
        <div className="inline-form">
          <input value={newStoreName} onChange={(event) => setNewStoreName(event.target.value)} placeholder="Nama toko" />
          <button className="icon-button" onClick={createStore} title="Tambah toko"><Plus size={18} /></button>
        </div>
        <div className="tip-list">
          {isTikTok ? (
            <>
              <p><CheckCircle2 size={16} /> Income dibaca dari sheet Detail pesanan.</p>
              <p><CheckCircle2 size={16} /> Semua Pesanan dipakai untuk status dan Seller SKU.</p>
              <p><CheckCircle2 size={16} /> Harga modal mengikuti SKU yang sama dengan Shopee.</p>
            </>
          ) : (
            <>
              <p><CheckCircle2 size={16} /> File iklan biasanya CSV dari Shopee Ads.</p>
              <p><CheckCircle2 size={16} /> Income dan shop stats bisa XLSX/XLS/CSV.</p>
              <p><CheckCircle2 size={16} /> SKU dan modal diisi setelah produk terdeteksi.</p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function FileInput({ name, title, accept, files, setFiles }) {
  const file = files[name];
  return (
    <label className="file-drop">
      <FileSpreadsheet size={22} />
      <div>
        <strong>{title}</strong>
        <span>{file?.name ?? "Pilih file"}</span>
      </div>
      <input
        type="file"
        accept={accept}
        required
        onChange={(event) => setFiles((current) => ({ ...current, [name]: event.target.files[0] }))}
      />
    </label>
  );
}

function SkuView({ mappings, storeId, onSaved }) {
  const [rows, setRows] = useState([]);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [processingImageId, setProcessingImageId] = useState(null);
  const [dialog, setDialog] = useState(null);

  useEffect(() => {
    setRows(mappings.map((row) => ({
      id: row.id,
      productId: row.product_id,
      productName: row.product_name,
      sku: row.sku ?? "",
      costPriceText: amountInput(row.cost_price ?? 0),
      wholesalePriceText: amountInput(row.wholesale_price ?? 0),
      imageBase64: row.image_base64 ?? null,
      imageChanged: false,
      dirty: false,
    })));
  }, [mappings]);

  const duplicateSkus = useMemo(() => {
    const counts = new Map();
    for (const row of rows) {
      const key = row.sku.trim().toLowerCase();
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return new Set([...counts.entries()].filter(([, count]) => count > 1).map(([sku]) => sku));
  }, [rows]);

  const filteredRows = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter((row) => (
      String(row.productId ?? "").toLowerCase().includes(term)
      || String(row.productName ?? "").toLowerCase().includes(term)
      || String(row.sku ?? "").toLowerCase().includes(term)
    ));
  }, [rows, query]);
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / mappingPageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filteredRows.slice((currentPage - 1) * mappingPageSize, currentPage * mappingPageSize);

  useEffect(() => {
    setPage(1);
  }, [query, storeId]);

  function updateRow(id, patch) {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch, dirty: true } : row)));
  }

  async function updateProductImage(id, file) {
    if (!file) return;
    setProcessingImageId(id);
    try {
      const imageBase64 = await optimizeProductImage(file);
      updateRow(id, { imageBase64, imageChanged: true });
    } catch (error) {
      setDialog({ type: "error", title: "Gambar gagal diproses", message: error.message });
    } finally {
      setProcessingImageId(null);
    }
  }

  async function saveAll() {
    if (duplicateSkus.size) {
      setDialog({
        type: "error",
        title: "SKU duplikat",
        message: "Ada SKU yang dipakai lebih dari satu produk. Perbaiki SKU yang ditandai sebelum menyimpan.",
      });
      return;
    }

    setSaving(true);
    try {
      const changedRows = rows.filter((row) => row.dirty);
      if (!changedRows.length) {
        setDialog({ type: "success", title: "Tidak ada perubahan", message: "Data mapping sudah sama dengan database." });
        return;
      }
      const payload = {
        storeId,
        items: changedRows.map((row) => ({
          id: row.id,
          sku: row.sku.trim(),
          costPrice: parseAmountInput(row.costPriceText),
          wholesalePrice: parseAmountInput(row.wholesalePriceText),
          imageChanged: row.imageChanged,
          imageBase64: row.imageChanged ? row.imageBase64 : undefined,
        })),
      };
      const result = await api.post("/mappings/bulk", payload);
      setDialog({
        type: "success",
        title: "Mapping tersimpan",
        message: `${result.saved} produk berhasil disimpan. Laporan profit sudah diperbarui.`,
      });
      await onSaved();
    } catch (err) {
      setDialog({
        type: "error",
        title: "Gagal menyimpan",
        message: err.message,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel sku-panel">
      <div className="panel-head">
        <div>
          <h2>Mapping SKU</h2>
          <p>Kelola gambar, SKU internal, harga modal, dan harga grosir setiap produk.</p>
        </div>
        <div className="sku-tools">
          <label className="search-control">
            <Search size={16} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari nama, ID, atau SKU" />
          </label>
          <button className="save-button" onClick={saveAll} disabled={saving || processingImageId !== null || !rows.some((row) => row.dirty)}>
            <Save size={16} /> {saving ? "Menyimpan..." : "Simpan Semua"}
          </button>
        </div>
      </div>
      <div className="table-wrap">
        <table className="mapping-table">
          <thead>
            <tr>
              <th>Gambar</th>
              <th>ID Produk / Sumber</th>
              <th>Nama Produk</th>
              <th>SKU Saya</th>
              <th>Harga Modal / Unit</th>
              <th>Harga Grosir / Unit</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan="6" className="empty-cell">Upload data dulu agar daftar produk muncul.</td></tr>
            )}
            {rows.length > 0 && filteredRows.length === 0 && (
              <tr><td colSpan="6" className="empty-cell">Tidak ada produk yang cocok dengan pencarian.</td></tr>
            )}
            {pageRows.map((row) => {
              const skuKey = row.sku.trim().toLowerCase();
              const isDuplicate = skuKey && duplicateSkus.has(skuKey);
              return (
              <tr key={row.id}>
                <td className="mapping-image-cell">
                  <div className="mapping-image-actions">
                    <label className={`mapping-image-control ${processingImageId === row.id ? "loading" : ""}`} title={row.imageBase64 ? "Ganti gambar" : "Tambah gambar"}>
                      {row.imageBase64
                        ? <img src={row.imageBase64} alt={row.productName || `Produk ${row.productId}`} />
                        : <ImagePlus size={22} aria-hidden="true" />}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        aria-label={`Pilih gambar ${row.productName || row.productId}`}
                        disabled={processingImageId !== null}
                        onChange={(event) => {
                          updateProductImage(row.id, event.target.files?.[0]);
                          event.target.value = "";
                        }}
                      />
                    </label>
                    {row.imageBase64 && (
                      <button
                        type="button"
                        className="mapping-image-remove"
                        title="Hapus gambar"
                        aria-label={`Hapus gambar ${row.productName || row.productId}`}
                        onClick={() => updateRow(row.id, { imageBase64: null, imageChanged: true })}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </td>
                <td className="mapping-product-id">{row.productId}</td>
                <td className="mapping-product-name">{row.productName}</td>
                <td className="mapping-sku-cell">
                  <input
                    className={`cell-input ${isDuplicate ? "invalid" : ""}`}
                    value={row.sku}
                    onChange={(event) => updateRow(row.id, { sku: event.target.value })}
                  />
                  {isDuplicate && <span className="field-error">SKU sudah dipakai di baris lain</span>}
                </td>
                <td className="mapping-price-cell">
                  <input
                    className="cell-input"
                    inputMode="numeric"
                    value={row.costPriceText}
                    onChange={(event) => updateRow(row.id, { costPriceText: amountInput(event.target.value) })}
                  />
                </td>
                <td className="mapping-price-cell">
                  <input
                    className="cell-input"
                    inputMode="numeric"
                    value={row.wholesalePriceText}
                    onChange={(event) => updateRow(row.id, { wholesalePriceText: amountInput(event.target.value) })}
                  />
                </td>
              </tr>
            );})}
          </tbody>
        </table>
      </div>
      <Pagination
        page={currentPage}
        totalPages={totalPages}
        totalItems={filteredRows.length}
        pageSize={mappingPageSize}
        onPageChange={setPage}
      />
      {dialog && (
        <div className="dialog-backdrop" role="presentation">
          <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="mapping-dialog-title">
            <div className={`dialog-icon ${dialog.type}`}>
              {dialog.type === "success" ? <CheckCircle2 size={22} /> : <CircleAlert size={22} />}
            </div>
            <h3 id="mapping-dialog-title">{dialog.title}</h3>
            <p>{dialog.message}</p>
            <button className="primary-button dialog-button" onClick={() => setDialog(null)}>OK</button>
          </div>
        </div>
      )}
    </section>
  );
}
