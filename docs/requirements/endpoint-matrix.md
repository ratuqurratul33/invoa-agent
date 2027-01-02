# Endpoint Matrix v1

Matrix ini menjadi daftar endpoint v1 bersama untuk frontend, backend, data, security, dan Agent. Endpoint baru untuk v1 memerlukan keputusan PM.

Acuan payload dan perilaku ada di [API requirements](api-requirements.md). Daftar ini memuat target v1. Semua PATCH data master menggunakan `id` di body.

| Area | Method | Endpoint | Kebutuhan FE |
|---|---|---|---|
| Health | GET | `/health` | Health check |
| Session | GET | `/api/v1/session` | S03–S07; verifikasi sesi Clerk |
| Profile | GET/PATCH | `/api/v1/profile` | Profil kedai dan pengaturan umum |
| Dashboard | GET | `/api/v1/dashboard/summary` | S08–S12 |
| Notifications | GET | `/api/v1/notifications` | Bell dan alert dashboard |
| Laporan | GET | `/api/v1/reports/cash-flow` | Ringkasan dan rincian mutasi per periode dan akun |
| Laporan | GET | `/api/v1/reports/cash-flow/export` | CSV atau PDF dari filter yang sama |
| Search | GET | `/api/v1/search` | Pencarian mitra, invoice, bahan |
| Cash | GET | `/api/v1/cash-accounts` | S47–S50 |
| Cash | GET | `/api/v1/cash-accounts/{id}/movements` | Ledger kas |
| Invoice | GET/POST | `/api/v1/invoices` | S39–S46 |
| Invoice | GET | `/api/v1/invoices/{id}` | Detail invoice dan PDF |
| Invoice | POST | `/api/v1/invoices/drafts` | Simpan draft manual tanpa mutasi |
| Invoice | POST | `/api/v1/invoices/{id}/deliver` | Catat penyerahan dengan waktu server |
| Invoice | POST | `/api/v1/invoices/{id}/issue` | Terbitkan draft tersimpan |
| Invoice | POST | `/api/v1/invoices/cash-sale` | Langsung lunas (tunai, transfer, e-wallet) |
| Invoice | POST | `/api/v1/invoices/{id}/payment` | Pembayaran penuh |
| Invoice | POST | `/api/v1/invoices/{id}/cancel` | Pembatalan invoice |
| Invoice | GET | `/api/v1/invoices/{id}/pdf` | Preview/download invoice PDF |
| Receipt | GET | `/api/v1/receipts/{id}/pdf` | Preview/download kwitansi PDF |
| Mitra dan supplier | GET | `/api/v1/partners` | Filter `?role=customer` atau `?role=supplier`, keduanya mencakup `both` |
| Mitra dan supplier | POST/PATCH | `/api/v1/partners` | Role di body saat membuat, ID di body saat PATCH |
| Ingredient | GET/POST/PATCH | `/api/v1/ingredients` | S19–S24, bahan dan stok |
| Ingredient | GET | `/api/v1/ingredients/{id}/price-history` | Riwayat harga |
| Purchase | POST | `/api/v1/purchases` | Pembelian bahan |
| Expense | GET/POST | `/api/v1/expenses` | Pengeluaran operasional |
| Menu/HPP | GET/POST/PATCH | `/api/v1/menus` | S25–S31, katalog menu |
| Menu/HPP | GET | `/api/v1/menus/{id}` | Detail menu dan resep |
| Resep | PATCH | `/api/v1/menus/recipe` | ID menu di body |
| HPP | POST | `/api/v1/menus/{id}/hpp-approval` | Persetujuan HPP dasar |
| Campaign | GET/POST/PATCH | `/api/v1/campaigns` | Satu menu, periode WIB, diskon per item |
| Tax | GET/PATCH | `/api/v1/settings/tax` | Pajak opsional |
| Settings | GET/PATCH | `/api/v1/settings` | Pengaturan usaha dan pajak. Tema lokal di browser |
| OCR | POST | `/api/v1/ocr/receipts` | S32–S38, upload dan draft bon |
| CSV | POST | `/api/v1/imports/csv/preview` | S51–S55, preview CSV |
| CSV | POST | `/api/v1/imports/csv/confirm` | Konfirmasi CSV |
| CSV | PATCH | `/api/v1/imports/csv/preview` | Revisi pemetaan, baris atau mode |
| CSV | POST | `/api/v1/imports/csv/cancel` | Batalkan batch |
| OCR | PATCH | `/api/v1/ocr/receipts` | Koreksi draft bon |
| OCR | POST | `/api/v1/ocr/receipts/{id}/confirm` | Setujui pembelian |
| OCR | POST | `/api/v1/ocr/receipts/{id}/cancel` | Batalkan draft |
| Audit | GET | `/api/v1/audit-logs` | Audit pemilik, filter tanggal dan aksi, pagination |
| VOA | POST | `/api/agent/drafts` | S56–S62 |
| VOA | POST | `/api/agent/drafts/{id}/revise` | Revisi draft |
| VOA | POST | `/api/agent/drafts/{id}/approve` | Persetujuan |
| VOA | POST | `/api/agent/drafts/{id}/cancel` | Pembatalan |

Semua endpoint bisnis memakai Clerk JWT RS256. Semua mutasi termasuk PATCH dan aksi Agent wajib memakai `Idempotency-Key`.
