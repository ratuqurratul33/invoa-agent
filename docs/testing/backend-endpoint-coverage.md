# Cakupan endpoint backend v1

Sumber dari [endpoint matrix](../requirements/endpoint-matrix.md). Terdapat 58 kombinasi metode dan rute pada 43 path. Semua terdaftar di router lokal.

Tes authenticated_writes_and_replay membaca matrix setiap kompilasi, mengganti {id} dengan probe, lalu mengirim setiap metode tanpa token ke router Axum. Kolom HTTP berisi hasil pemeriksaan ini. Kode 401 menunjukkan rute terlindungi. Keberhasilan transaksi diuji terpisah melalui kelompok di kolom terakhir. Angka ini tidak mengukur cakupan baris kode atau seluruh variasi payload.

| Metode | Rute | HTTP tanpa sesi | Kelompok pengujian |
|---|---|---|---|
| GET | `/health` | 200 | Health |
| GET | `/api/v1/session` | 401 | Master data dan sesi |
| GET | `/api/v1/profile` | 401 | Master data dan sesi |
| PATCH | `/api/v1/profile` | 401 | Master data dan sesi |
| GET | `/api/v1/dashboard/summary` | 401 | Dashboard dan laporan |
| GET | `/api/v1/notifications` | 401 | Dashboard dan laporan |
| GET | `/api/v1/reports/cash-flow` | 401 | Dashboard dan laporan |
| GET | `/api/v1/reports/cash-flow/export` | 401 | Dashboard dan laporan |
| GET | `/api/v1/search` | 401 | Simulasi kedai dan buku kas |
| GET | `/api/v1/cash-accounts` | 401 | Simulasi kedai dan buku kas |
| GET | `/api/v1/cash-accounts/{id}/movements` | 401 | Simulasi kedai dan buku kas |
| GET | `/api/v1/invoices` | 401 | Invoice dan pembayaran |
| POST | `/api/v1/invoices` | 401 | Invoice dan pembayaran |
| GET | `/api/v1/invoices/{id}` | 401 | Invoice dan pembayaran |
| POST | `/api/v1/invoices/drafts` | 401 | Invoice dan pembayaran |
| POST | `/api/v1/invoices/{id}/deliver` | 401 | Invoice dan pembayaran |
| POST | `/api/v1/invoices/{id}/issue` | 401 | Invoice dan pembayaran |
| POST | `/api/v1/invoices/cash-sale` | 401 | Invoice dan pembayaran |
| POST | `/api/v1/invoices/{id}/payment` | 401 | Invoice dan pembayaran |
| POST | `/api/v1/invoices/{id}/cancel` | 401 | Invoice dan pembayaran |
| GET | `/api/v1/invoices/{id}/pdf` | 401 | Invoice dan pembayaran |
| GET | `/api/v1/receipts/{id}/pdf` | 401 | Invoice dan pembayaran |
| GET | `/api/v1/partners` | 401 | Master data dan sesi |
| POST | `/api/v1/partners` | 401 | Master data dan sesi |
| PATCH | `/api/v1/partners` | 401 | Master data dan sesi |
| GET | `/api/v1/ingredients` | 401 | Inventory dan HPP |
| POST | `/api/v1/ingredients` | 401 | Inventory dan HPP |
| PATCH | `/api/v1/ingredients` | 401 | Inventory dan HPP |
| GET | `/api/v1/ingredients/{id}/price-history` | 401 | Inventory dan HPP |
| POST | `/api/v1/purchases` | 401 | Inventory dan HPP |
| GET | `/api/v1/expenses` | 401 | Simulasi kedai dan buku kas |
| POST | `/api/v1/expenses` | 401 | Simulasi kedai dan buku kas |
| GET | `/api/v1/menus` | 401 | Inventory dan HPP |
| POST | `/api/v1/menus` | 401 | Inventory dan HPP |
| PATCH | `/api/v1/menus` | 401 | Inventory dan HPP |
| GET | `/api/v1/menus/{id}` | 401 | Inventory dan HPP |
| PATCH | `/api/v1/menus/recipe` | 401 | Inventory dan HPP |
| POST | `/api/v1/menus/{id}/hpp-approval` | 401 | Inventory dan HPP |
| GET | `/api/v1/campaigns` | 401 | Campaign, pengaturan dan audit |
| POST | `/api/v1/campaigns` | 401 | Campaign, pengaturan dan audit |
| PATCH | `/api/v1/campaigns` | 401 | Campaign, pengaturan dan audit |
| GET | `/api/v1/settings/tax` | 401 | Campaign, pengaturan dan audit |
| PATCH | `/api/v1/settings/tax` | 401 | Campaign, pengaturan dan audit |
| GET | `/api/v1/settings` | 401 | Campaign, pengaturan dan audit |
| PATCH | `/api/v1/settings` | 401 | Campaign, pengaturan dan audit |
| POST | `/api/v1/ocr/receipts` | 401 | Impor CSV dan OCR |
| POST | `/api/v1/imports/csv/preview` | 401 | Impor CSV dan OCR |
| POST | `/api/v1/imports/csv/confirm` | 401 | Impor CSV dan OCR |
| PATCH | `/api/v1/imports/csv/preview` | 401 | Impor CSV dan OCR |
| POST | `/api/v1/imports/csv/cancel` | 401 | Impor CSV dan OCR |
| PATCH | `/api/v1/ocr/receipts` | 401 | Impor CSV dan OCR |
| POST | `/api/v1/ocr/receipts/{id}/confirm` | 401 | Impor CSV dan OCR |
| POST | `/api/v1/ocr/receipts/{id}/cancel` | 401 | Impor CSV dan OCR |
| GET | `/api/v1/audit-logs` | 401 | Campaign, pengaturan dan audit |
| POST | `/api/agent/drafts` | 401 | Agent, provider uji |
| POST | `/api/agent/drafts/{id}/revise` | 401 | Agent, provider uji |
| POST | `/api/agent/drafts/{id}/approve` | 401 | Agent, provider uji |
| POST | `/api/agent/drafts/{id}/cancel` | 401 | Agent, provider uji |

## Lokasi bukti

- [Router](../../backend/src/routes.rs) memeriksa health, fallback dan CORS.
- [Skenario HTTP](../../backend/src/master_data/http_tests.rs) mencakup sesi, master data, inventory_flow, commerce_flow, reports_flow dan business_flow. Search diuji melalui nama bahan dan dua profil. Pencarian nomor invoice dan nama mitra masih perlu evaluasi UX.
- [Invoice](../../backend/src/invoices/integration.rs) mencakup lifecycle, pembayaran bersamaan, pembayaran historis dan dokumen.
- [Impor](../../backend/src/imports/integration.rs) memakai file CSV dan ekstraktor OCR fixture. Hasil ekstraksi penyedia eksternal belum diperiksa.
- [Agent](../../backend/src/agent/tests.rs) menjalankan lifecycle empat transaksi melalui service dengan provider uji. HTTP memeriksa autentikasi, profil asing, input dan kondisi provider offline. Alur percakapan dengan model asli belum diuji.
- [Integrasi React](../../frontend/integration.test.mjs) memakai respons tiruan. Uji preview memeriksa navigasi dan aset hasil build. Pengujian browser dengan sesi Clerk dan data staging tetap terpisah.
