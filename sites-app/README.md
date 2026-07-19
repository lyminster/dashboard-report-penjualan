# SalesPilot Commerce - Sites

Versi full-stack SalesPilot untuk OpenAI Sites.

## Arsitektur

- Vinext/React untuk tampilan.
- Cloudflare Worker API melalui `app/api/[...path]/route.js`.
- D1 binding `DB` untuk seluruh data toko, mapping SKU, import, dan laporan.
- SheetJS untuk parsing upload Shopee dan TikTok Shop.

## Perintah

```bash
npm install
npm run build
npm run dev
```

Konfigurasi Sites berada di `.openai/hosting.json` dan migration D1 berada di `drizzle/`.

`0000_salespilot.sql` membuat schema. `0001_railway_seed.sql` mengisi snapshot Tamai dan Tacuan dari export PostgreSQL terakhir.
