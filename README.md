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
- Thumbnail produk pada dashboard yang dapat diklik untuk membuka preview gambar.
- Menu mapping produk berisi gambar, SKU internal, harga modal, dan harga grosir.
- Seller SKU TikTok otomatis memakai harga modal SKU yang sama dari toko tersebut.
- Next.js menangani frontend dan backend API dalam satu proses lokal.
- PostgreSQL berjalan di Docker Compose `dashboard_report_penjualan` dengan volume persisten.

## Jalan Lokal

Persyaratan:

- Node.js 22 atau lebih baru.
- Docker Desktop dalam keadaan aktif.

Install dependency satu kali:

```bash
npm install
```

Setelah itu cukup jalankan:

```bash
npm start
```

`npm start` otomatis:

1. Menyalakan container `dashboard-report-penjualan-postgres`.
2. Membuat database `dashboard_report_penjualan` bila belum ada.
3. Membuat atau memperbarui schema database.
4. Mengisi seed Tamai dan Tacuan bila database masih kosong.
5. Menjalankan Next.js di:

```text
http://localhost:3001
```

Database menggunakan konfigurasi default berikut:

```text
Host     : localhost
Port     : 5434
Database : dashboard_report_penjualan
Username : packrec
Password : packrec
```

Jika dibutuhkan, koneksi dapat dioverride melalui environment variable `DATABASE_URL`.

Perintah tambahan:

```bash
npm run build
npm run db:up
npm run db:logs
npm run db:down
```

`npm run db:down` menghentikan container tanpa menghapus data. Volume PostgreSQL tetap tersimpan untuk pemakaian berikutnya.

## Arsitektur Lokal

- Halaman React berada di `app/`.
- Backend menggunakan Next.js Route Handler di `app/api/[...path]/route.js`.
- Query PostgreSQL dan inisialisasi database berada di `lib-db.js`.
- Schema dan seed berada di `database/`.
- File Excel diproses langsung saat upload dan tidak disimpan sebagai file permanen.

## Catatan Data Shopee

Parser dibuat toleran terhadap variasi nama kolom umum seperti `ID Produk`, `Nama Produk`, `Income`, `Biaya Iklan`, `Produk Terjual`, dan sejenisnya. Jika file Shopee Anda punya header yang sangat berbeda, upload tetap akan jalan tetapi sebagian angka bisa kosong; kirim contoh header tersebut lalu mapping parser bisa ditambah.

Untuk format file Shopee yang saat ini diuji:

- File iklan dibaca dari header `Kode Produk`, `Nama Iklan`, `Dilihat`, `Jumlah Klik`, `Konversi`, `Produk Terjual`, `Omzet Penjualan`, dan `Biaya`.
- Baris grup GMV Max tanpa `Kode Produk` tetap masuk ke total biaya iklan sebagai `Iklan Toko (tanpa ID Produk)`, tetapi tidak dibuat sebagai mapping SKU palsu.
- File Shop Stats hanya dipakai untuk ringkasan status transaksi toko seperti `Pesanan Dibuat`, `Pesanan Siap Dikirim`, dan `Pesanan Dibayar`.
- Format Income lama tetap didukung melalui sheet `Income`, terutama kolom `No. Pesanan` dan `Total Penghasilan`, lalu dijoin ke `Order Processing Fee` atau `Seller Fee`.
- Format Income baru dibaca dari sheet `Penghasilan`: baris `Order` menjadi sumber total dana dilepas dan omzet, sedangkan baris `Sku` menjadi sumber ID produk, nama produk, dan quantity.
- Pada format baru, komponen pelepasan dana dari `Harga Produk` sampai `PPh 22` dijumlahkan per nomor pesanan dan dialokasikan ke SKU berdasarkan prorata `Biaya Proses Pesanan`.
- SKU pada transaksi refund penuh tetap tersimpan untuk audit, tetapi tidak menambah quantity atau modal.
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
- gambar produk Mapping SKU dalam bentuk Base64 yang sudah diperkecil otomatis;
- harga grosir produk sebagai referensi, tanpa mengubah perhitungan profit.

Yang tidak disimpan:

- file asli `.xlsx`, `.xls`, atau `.csv`;
- salinan file yang bisa didownload ulang dari aplikasi.

Jika suatu periode diupload ulang untuk toko yang sama, data hasil parsing periode tersebut akan diganti dengan hasil upload terbaru.
