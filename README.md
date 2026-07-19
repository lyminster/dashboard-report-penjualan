# SalesPilot Commerce

Aplikasi web untuk mengolah laporan Shopee dan TikTok Shop per toko dan periode, lalu melihat pendapatan, settlement, biaya, margin, serta profit bersih berdasarkan SKU dan harga modal.

## Fitur

- Multi toko.
- Dashboard Shopee dan TikTok Shop yang terpisah.
- Upload bulanan untuk 3 file: Iklan Shopee, Income Shopee, dan Shopee Shop Stats.
- Upload bulanan untuk 2 file TikTok: Income/Settlement dan Semua Pesanan.
- Upload ulang toko + bulan + tahun yang sama otomatis mengganti data lama.
- Laporan berdasarkan bulan atau full tahun.
- Laporan tahunan semua toko yang membandingkan modal dan profit Shopee/TikTok, lengkap dengan grafik dan grand total.
- Grafik tren income, biaya iklan, dan profit bersih.
- Tabel profit per produk.
- Menu mapping ID produk Shopee ke SKU internal dan harga modal.
- Seller SKU TikTok otomatis memakai harga modal SKU yang sama dari toko tersebut.
- Versi utama di OpenAI Sites memakai Cloudflare D1, sehingga frontend, API, dan database berada dalam satu deployment.

## Jalan Lokal

```bash
npm install
npm run build
npm start
```

Buka:

```text
http://localhost:3000
```

Untuk mode development:

```bash
npm run dev
```

Frontend development berjalan di `http://localhost:5173` dan API di `http://localhost:3000`.

## Deploy OpenAI Sites

Aplikasi Sites berada di folder `sites-app/` dan sudah mencakup:

- frontend Vinext/React;
- API route berbasis Cloudflare Worker;
- database D1 dengan schema dan seed data Tamai/Tacuan;
- parser upload Shopee dan TikTok Shop.

Build lokal:

```bash
cd sites-app
npm install
npm run build
```

Konfigurasi project dan binding database tersimpan di `sites-app/.openai/hosting.json`. Migration D1 berada di `sites-app/drizzle/`. File `0001_railway_seed.sql` berisi data awal dari export PostgreSQL terakhir dan hanya dijalankan saat database Sites dibuat.

File Excel/CSV tetap tidak disimpan sebagai file. Worker membaca upload di memori request, menyimpan hasil ekstraknya ke D1, lalu melepaskan buffer setelah request selesai.

## Deploy Railway (Legacy)

1. Push project ini ke GitHub.
2. Buat project baru di Railway dari repo tersebut.
3. Tambahkan PostgreSQL plugin jika ingin database production yang persistent.
4. Set environment variable `DATABASE_URL` dari PostgreSQL plugin.
5. Railway akan menjalankan:

```bash
npm start
```

Build command akan terdeteksi dari `package.json`. Jika perlu, set manual:

```bash
npm install && npm run build
```

### Penggunaan Memory di Railway

- Parser Excel dimuat hanya ketika ada proses upload, sehingga proses yang baru bangun dari sleep memakai memory lebih kecil.
- Upload diproses melalui file sementara di disk container dan otomatis dihapus setelah request selesai.
- PostgreSQL memakai maksimal 3 koneksi per instance secara default. Nilai ini dapat diubah dengan environment variable `PG_POOL_MAX`.
- Endpoint `GET /api/health` menampilkan `rss` dan `heapUsed` dalam MB untuk membantu memantau memory aplikasi.
- Data mentah tetap disimpan satu kali di tabel `raw_rows`; tabel ringkasan produk tidak lagi menyimpan salinan JSON yang sama.

## Catatan Data Shopee

Parser dibuat toleran terhadap variasi nama kolom umum seperti `ID Produk`, `Nama Produk`, `Income`, `Biaya Iklan`, `Produk Terjual`, dan sejenisnya. Jika file Shopee Anda punya header yang sangat berbeda, upload tetap akan jalan tetapi sebagian angka bisa kosong; kirim contoh header tersebut lalu mapping parser bisa ditambah.

Untuk format file Shopee yang saat ini diuji:

- File iklan dibaca dari header `Kode Produk`, `Nama Iklan`, `Dilihat`, `Jumlah Klik`, `Konversi`, `Produk Terjual`, `Omzet Penjualan`, dan `Biaya`.
- File Shop Stats hanya dipakai untuk ringkasan status transaksi toko seperti `Pesanan Dibuat`, `Pesanan Siap Dikirim`, dan `Pesanan Dibayar`.
- File Income dibaca dari sheet `Income`, terutama kolom `No. Pesanan` dan `Total Penghasilan`.
- Income per produk dijoin melalui sheet `Order Processing Fee` atau `Seller Fee`, memakai `No. Pesanan`, `ID Produk`, dan `Nama Produk`.
- Omzet, qty transaksi, income diterima, modal, dan profit produk di laporan cash/profit hanya dihitung dari file Income.
- Jika satu nomor pesanan berisi lebih dari satu produk, `Total Penghasilan` order dialokasikan ke baris produk memakai bobot `Biaya Proses Pesanan per Produk (Prorata harga produk tiap pesanan)`.

## Catatan Data TikTok Shop

Pilih `TikTok Shop` pada sidebar, buka menu Upload Data, lalu upload dua file untuk toko, bulan, dan tahun yang dipilih:

1. File Income/Settlement yang memiliki sheet `Detail pesanan`.
2. File Semua Pesanan yang memiliki sheet `OrderSKUList`.

Aturan perhitungannya:

- Pendapatan kotor, dana diselesaikan, dan biaya TikTok diambil dari file Income/Settlement.
- Status selesai, dibatalkan, quantity return/cancel, nama produk, dan Seller SKU diambil dari file Semua Pesanan.
- Kedua file dijoin berdasarkan `Order ID`.
- Jika satu order memiliki lebih dari satu SKU, settlement dialokasikan proporsional berdasarkan `SKU Subtotal After Discount`.
- Total modal memakai quantity bersih yang berhasil direkonsiliasi dikali harga modal Seller SKU.
- Order settlement yang tidak ditemukan pada file Semua Pesanan tetap masuk ke total dana, tetapi ditampilkan sebagai peringatan rekonsiliasi dan tidak dialokasikan ke produk/modal.
- Upload ulang periode TikTok hanya mengganti data TikTok pada periode tersebut dan tidak menghapus data Shopee.

File TikTok yang sudah diuji memiliki kolom utama `ID Pesanan/Penyesuaian`, `Jumlah penyelesaian pembayaran`, `Total Pendapatan`, `Total Biaya`, `Order ID`, `Order Status`, `Seller SKU`, `Product Name`, `Quantity`, dan `SKU Subtotal After Discount`.

## Laporan Tahunan Semua Toko

Menu `Laporan Tahunan` menampilkan seluruh toko untuk tahun yang dipilih, termasuk toko yang belum memiliki transaksi.

- Profit Shopee dihitung dari income dilepas dikurangi modal dan biaya iklan.
- Profit TikTok dihitung dari settlement dikurangi modal karena biaya TikTok sudah termasuk dalam nilai settlement.
- Tabel menampilkan modal dan profit setiap marketplace, total profit per toko, serta grand total semua toko.
- Status `Perlu diperiksa` muncul jika masih ada SKU tanpa harga modal atau settlement TikTok yang belum cocok dengan file Semua Pesanan.

## Penyimpanan File Upload

File Excel/CSV asli yang diupload tidak disimpan permanen oleh aplikasi. File hanya dibaca saat request upload berjalan, lalu hasil parsing-nya dimasukkan ke database.

Yang disimpan di database:

- metadata upload seperti nama file, jenis file, periode, dan jumlah row;
- data hasil ekstrak untuk laporan penjualan, iklan, status transaksi, dan mapping produk;
- ringkasan settlement dan hasil rekonsiliasi TikTok per periode;
- raw row hasil parsing dalam bentuk JSON untuk kebutuhan audit/debug.

Yang tidak disimpan:

- file asli `.xlsx`, `.xls`, atau `.csv`;
- salinan file yang bisa didownload ulang dari aplikasi.

Jika suatu periode diupload ulang untuk toko yang sama, data hasil parsing periode tersebut akan diganti dengan hasil upload terbaru.
