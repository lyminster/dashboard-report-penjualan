import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Database,
  FileSpreadsheet,
  LineChart,
  PackageSearch,
  Plus,
  RefreshCw,
  Save,
  Search,
  Store,
  Upload,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import "./styles.css";

const api = {
  async get(path) {
    const response = await fetch(`/api${path}`);
    if (!response.ok) throw new Error((await response.json()).error);
    return response.json();
  },
  async post(path, body) {
    const response = await fetch(`/api${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error((await response.json()).error);
    return response.json();
  },
  async put(path, body) {
    const response = await fetch(`/api${path}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error((await response.json()).error);
    return response.json();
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

function App() {
  const [activeView, setActiveView] = useState("dashboard");
  const [stores, setStores] = useState([]);
  const [storeId, setStoreId] = useState("");
  const [year, setYear] = useState("2026");
  const [month, setMonth] = useState("1");
  const [report, setReport] = useState(null);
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
        api.get(`/report?storeId=${storeId}&year=${year}&month=${month}`),
        api.get(`/mappings?storeId=${storeId}`),
      ]);
      setReport(nextReport);
      setMappings(nextMappings);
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
    refresh();
  }, [storeId, year, month]);

  const selectedStore = stores.find((store) => String(store.id) === String(storeId));
  const currentLabel = month === "all"
    ? `Full Tahun ${year}`
    : `${months.find(([value]) => value === month)?.[1]} ${year}`;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><BarChart3 size={20} /></div>
          <div>
            <strong>SalesPilot</strong>
            <span>Shopee</span>
          </div>
        </div>
        <nav className="nav-list">
          <button className={activeView === "dashboard" ? "active" : ""} onClick={() => setActiveView("dashboard")}>
            <LineChart size={18} /> Dashboard
          </button>
          <button className={activeView === "upload" ? "active" : ""} onClick={() => setActiveView("upload")}>
            <Upload size={18} /> Upload Data
          </button>
          <button className={activeView === "sku" ? "active" : ""} onClick={() => setActiveView("sku")}>
            <PackageSearch size={18} /> SKU & Modal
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
            <h1>{activeView === "dashboard" ? "Dashboard" : activeView === "upload" ? "Upload Data Bulanan" : "Mapping SKU & Harga Modal"}</h1>
            <p>{selectedStore?.name ?? "Toko"} · {currentLabel}</p>
          </div>
          <div className="toolbar">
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
            <SelectControl
              icon={<CalendarDays size={16} />}
              value={year}
              onChange={setYear}
              ariaLabel="Pilih tahun laporan"
              options={yearOptions}
              className="year-select"
            />
            <button className="icon-button" onClick={refresh} title="Refresh"><RefreshCw size={17} /></button>
          </div>
        </header>

        {error && <div className="alert error">{error}</div>}
        {notice && <div className="alert success">{notice}</div>}

        {activeView === "dashboard" && <Dashboard report={report} loading={loading} />}
        {activeView === "upload" && (
          <UploadView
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

function Dashboard({ report, loading }) {
  const totals = report?.totals ?? {};
  const products = report?.products ?? [];
  const topProducts = useMemo(() => [...products].sort((a, b) => b.netProfit - a.netProfit).slice(0, 8), [products]);
  const isYearReport = report?.range?.start !== report?.range?.end;

  if (loading) return <div className="empty-state">Memuat laporan...</div>;

  return (
    <section className="dashboard-grid">
      <div className="kpi-strip">
        <Kpi title="Omzet" value={currency(totals.grossSales)} note={`${number(totals.quantity)} unit`} />
        <Kpi title="Income Diterima" value={currency(totals.incomeReceived)} note="Dana dilepas Shopee" />
        <Kpi title="Biaya Iklan" value={currency(totals.adSpend)} note={`ROAS ${Number(totals.roas ?? 0).toFixed(2)}x`} />
        <Kpi title="Total Modal" value={currency(totals.cogs)} note="COGS dari SKU & modal" />
        <Kpi title="Profit Bersih" value={currency(totals.netProfit)} note={`Margin ${percent(totals.margin)}`} intent={totals.netProfit >= 0 ? "good" : "bad"} />
      </div>

      <ReportActivity report={report} isYearReport={isYearReport} />

      <div className="panel chart-panel wide">
        <div className="panel-head">
          <div>
            <h2>Tren Penjualan</h2>
            <p>Omzet, income diterima, iklan, dan profit bersih setelah modal.</p>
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
              <Area type="monotone" dataKey="incomeReceived" name="Income" stroke="#0f766e" fill="url(#income)" strokeWidth={2} />
              <Area type="monotone" dataKey="adSpend" name="Iklan" stroke="#d97706" fill="#fef3c7" strokeWidth={2} />
              <Area type="monotone" dataKey="netProfit" name="Profit bersih" stroke="#2563eb" fill="#dbeafe" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="panel chart-panel">
        <div className="panel-head">
          <div>
            <h2>Profit Produk Teratas</h2>
            <p>Berdasarkan SKU dan modal yang sudah diisi.</p>
          </div>
        </div>
        <div className="chart-wrap small">
          <ResponsiveContainer>
            <BarChart data={topProducts}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="sku" tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={compact} tick={{ fontSize: 12 }} />
              <Tooltip formatter={(value) => currency(value)} />
              <Bar dataKey="netProfit" name="Profit" fill="#0f766e" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="panel wide-table">
        <div className="panel-head">
          <div>
            <h2>Profit per Produk</h2>
            <p>{products.length ? `${products.length} produk terdeteksi dari upload.` : "Belum ada data untuk periode ini."}</p>
          </div>
        </div>
        <ProductTable products={products} />
      </div>
    </section>
  );
}

function ReportActivity({ report, isYearReport }) {
  return (
    <>
      <StatusPanel items={report?.statusStats ?? []} isYearReport={isYearReport} />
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

function StatusPanel({ items, isYearReport = false }) {
  const periods = useMemo(() => uniquePeriods(items), [items]);
  const [activePeriod, setActivePeriod] = useState("");
  const selectedPeriod = periods.includes(activePeriod) ? activePeriod : periods[0] ?? "";
  const visibleItems = isYearReport && selectedPeriod ? items.filter((item) => item.period === selectedPeriod) : items;

  useEffect(() => {
    if (isYearReport && periods.length && !periods.includes(activePeriod)) setActivePeriod(periods[0]);
  }, [activePeriod, isYearReport, periods]);

  return (
      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>Status Transaksi Shopee</h2>
            <p>Ringkasan dari file Shop Stats, bukan dasar cash profit.</p>
          </div>
        </div>
        {isYearReport && periods.length > 0 && (
          <MonthTabs periods={periods} activePeriod={selectedPeriod} onChange={setActivePeriod} />
        )}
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
      </div>
  );
}

function UploadStatusPanel({ items, isYearReport = false }) {
  const periods = useMemo(() => uniquePeriods(items), [items]);
  const [activePeriod, setActivePeriod] = useState("");
  const selectedPeriod = periods.includes(activePeriod) ? activePeriod : periods[0] ?? "";
  const visibleItems = isYearReport && selectedPeriod ? items.filter((item) => item.period === selectedPeriod) : items;

  useEffect(() => {
    if (isYearReport && periods.length && !periods.includes(activePeriod)) setActivePeriod(periods[0]);
  }, [activePeriod, isYearReport, periods]);

  return (
      <div className="panel">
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
                <strong>{item.kind.toUpperCase()}</strong>
                <span>{item.filename}</span>
              </div>
              <em>{number(item.row_count)} row</em>
            </div>
          ))}
        </div>
      </div>
  );
}

function Kpi({ title, value, note, intent }) {
  return (
    <div className={`kpi ${intent ?? ""}`}>
      <span>{title}</span>
      <strong>{value}</strong>
      <em>{note}</em>
    </div>
  );
}

function ProductTable({ products }) {
  const [page, setPage] = useState(1);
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
  }, [products]);

  return (
    <>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Produk</th>
              <th>SKU</th>
              <th>Qty</th>
              <th>Income</th>
              <th>Iklan</th>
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
                <td>
                  <strong>{item.productName || item.productId}</strong>
                  <span>{item.productId}</span>
                </td>
                <td>{item.sku || <span className="tag warn">Belum mapping</span>}</td>
                <td>{number(item.quantity)}</td>
                <td>{currency(item.incomeReceived)}</td>
                <td>{currency(item.adSpend)}</td>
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

function UploadView({ stores, storeId, setStoreId, year, setYear, month, setMonth, onUploaded, onStoreCreated }) {
  const [files, setFiles] = useState({});
  const [newStoreName, setNewStoreName] = useState("");
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");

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
      for (const key of ["ads", "income", "stats"]) form.append(key, files[key]);
      const response = await fetch("/api/imports", { method: "POST", body: form });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error);
      setFiles({});
      event.target.reset();
      onUploaded(`Upload ${json.period} berhasil. Data lama periode tersebut sudah diganti.`);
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
            <h2>Upload 3 File Bulanan</h2>
            <p>Jika toko dan periode sudah ada, data lama akan diganti.</p>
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

        <FileInput name="ads" title="File Iklan Shopee" accept=".csv,.xlsx,.xlxs,.xls" files={files} setFiles={setFiles} />
        <FileInput name="income" title="File Income Dilepas" accept=".xlsx,.xlxs,.xls,.csv" files={files} setFiles={setFiles} />
        <FileInput name="stats" title="File Shopee Shop Stats" accept=".xlsx,.xlxs,.xls,.csv" files={files} setFiles={setFiles} />

        <button className="primary-button" disabled={busy || !files.ads || !files.income || !files.stats}>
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
          <p><CheckCircle2 size={16} /> File iklan biasanya CSV dari Shopee Ads.</p>
          <p><CheckCircle2 size={16} /> Income dan shop stats bisa XLSX/XLS/CSV.</p>
          <p><CheckCircle2 size={16} /> SKU dan modal diisi setelah produk terdeteksi.</p>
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
  const [dialog, setDialog] = useState(null);

  useEffect(() => {
    setRows(mappings.map((row) => ({
      id: row.id,
      productId: row.product_id,
      productName: row.product_name,
      sku: row.sku ?? "",
      costPriceText: amountInput(row.cost_price ?? 0),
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
      row.productId.toLowerCase().includes(term)
      || row.productName.toLowerCase().includes(term)
      || row.sku.toLowerCase().includes(term)
    ));
  }, [rows, query]);
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / mappingPageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filteredRows.slice((currentPage - 1) * mappingPageSize, currentPage * mappingPageSize);

  useEffect(() => {
    setPage(1);
  }, [query, storeId]);

  function updateRow(id, patch) {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));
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
      const payload = {
        storeId,
        items: rows.map((row) => ({
          id: row.id,
          sku: row.sku.trim(),
          costPrice: parseAmountInput(row.costPriceText),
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
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Mapping SKU</h2>
          <p>Masukkan SKU internal dan harga modal per unit untuk menghitung profit bersih.</p>
        </div>
        <div className="sku-tools">
          <label className="search-control">
            <Search size={16} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari nama, ID, atau SKU" />
          </label>
          <button className="save-button" onClick={saveAll} disabled={saving || rows.length === 0}>
            <Save size={16} /> {saving ? "Menyimpan..." : "Simpan Semua"}
          </button>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID Produk Shopee</th>
              <th>Nama Produk</th>
              <th>SKU Saya</th>
              <th>Harga Modal / Unit</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan="4" className="empty-cell">Upload data dulu agar daftar produk muncul.</td></tr>
            )}
            {rows.length > 0 && filteredRows.length === 0 && (
              <tr><td colSpan="4" className="empty-cell">Tidak ada produk yang cocok dengan pencarian.</td></tr>
            )}
            {pageRows.map((row) => {
              const skuKey = row.sku.trim().toLowerCase();
              const isDuplicate = skuKey && duplicateSkus.has(skuKey);
              return (
              <tr key={row.id}>
                <td>{row.productId}</td>
                <td>{row.productName}</td>
                <td>
                  <input
                    className={`cell-input ${isDuplicate ? "invalid" : ""}`}
                    value={row.sku}
                    onChange={(event) => updateRow(row.id, { sku: event.target.value })}
                  />
                  {isDuplicate && <span className="field-error">SKU sudah dipakai di baris lain</span>}
                </td>
                <td>
                  <input
                    className="cell-input"
                    inputMode="numeric"
                    value={row.costPriceText}
                    onChange={(event) => updateRow(row.id, { costPriceText: amountInput(event.target.value) })}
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

createRoot(document.getElementById("root")).render(<App />);
