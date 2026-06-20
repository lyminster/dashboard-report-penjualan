# SalesPilot Shopee

Aplikasi web untuk upload 3 laporan Shopee per toko dan periode, lalu melihat omzet, income diterima, biaya iklan, ROAS, margin, serta profit bersih berdasarkan SKU internal dan harga modal.

## Fitur

- Multi toko.
- Upload bulanan untuk 3 file: Iklan Shopee, Income Shopee, dan Shopee Shop Stats.
- Upload ulang toko + bulan + tahun yang sama otomatis mengganti data lama.
- Laporan berdasarkan bulan atau full tahun.
- Grafik tren income, biaya iklan, dan profit bersih.
- Tabel profit per produk.
- Menu mapping ID produk Shopee ke SKU internal dan harga modal.
- Database lokal SQLite, atau PostgreSQL jika `DATABASE_URL` diset di Railway.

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

## Deploy Railway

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

## Catatan Data Shopee

Parser dibuat toleran terhadap variasi nama kolom umum seperti `ID Produk`, `Nama Produk`, `Income`, `Biaya Iklan`, `Produk Terjual`, dan sejenisnya. Jika file Shopee Anda punya header yang sangat berbeda, upload tetap akan jalan tetapi sebagian angka bisa kosong; kirim contoh header tersebut lalu mapping parser bisa ditambah.

Untuk format file Shopee yang saat ini diuji:

- File iklan dibaca dari header `Kode Produk`, `Nama Iklan`, `Dilihat`, `Jumlah Klik`, `Konversi`, `Produk Terjual`, `Omzet Penjualan`, dan `Biaya`.
- File Shop Stats hanya dipakai untuk ringkasan status transaksi toko seperti `Pesanan Dibuat`, `Pesanan Siap Dikirim`, dan `Pesanan Dibayar`.
- File Income dibaca dari sheet `Income`, terutama kolom `No. Pesanan` dan `Total Penghasilan`.
- Income per produk dijoin melalui sheet `Order Processing Fee` atau `Seller Fee`, memakai `No. Pesanan`, `ID Produk`, dan `Nama Produk`.
- Omzet, qty transaksi, income diterima, modal, dan profit produk di laporan cash/profit hanya dihitung dari file Income.
- Jika satu nomor pesanan berisi lebih dari satu produk, `Total Penghasilan` order dialokasikan ke baris produk memakai bobot `Biaya Proses Pesanan per Produk (Prorata harga produk tiap pesanan)`.

## Penyimpanan File Upload

File Excel/CSV asli yang diupload tidak disimpan permanen oleh aplikasi. File hanya dibaca saat request upload berjalan, lalu hasil parsing-nya dimasukkan ke database.

Yang disimpan di database:

- metadata upload seperti nama file, jenis file, periode, dan jumlah row;
- data hasil ekstrak untuk laporan penjualan, iklan, status transaksi, dan mapping produk;
- raw row hasil parsing dalam bentuk JSON untuk kebutuhan audit/debug.

Yang tidak disimpan:

- file asli `.xlsx`, `.xls`, atau `.csv`;
- salinan file yang bisa didownload ulang dari aplikasi.

Jika suatu periode diupload ulang untuk toko yang sama, data hasil parsing periode tersebut akan diganti dengan hasil upload terbaru.
