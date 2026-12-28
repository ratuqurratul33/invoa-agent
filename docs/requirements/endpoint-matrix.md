# Endpoint Matrix v1

Matrix ini menjadi daftar endpoint v1 bersama untuk frontend, backend, data, security, dan Agent. Endpoint baru untuk v1 memerlukan keputusan PM.

| Area | UI | Endpoint | Method |
|---|---|---|---|
| Session | Login/session | `/api/v1/session` | GET |
| Dashboard | Dashboard | `/api/v1/dashboard/summary` | GET |
| Mitra | Customer | `/api/v1/partners?role=customer` | GET |
| Mitra | Tambah/edit customer | `/api/v1/partners` | POST/PATCH |
| Supplier | Sumber pengeluaran | `/api/v1/partners?role=supplier` | GET/POST/PATCH |
| Invoice | List/form | `/api/v1/invoices` | GET/POST |
| Invoice | Pembayaran | `/api/v1/invoices/{id}/payment` | POST |
| Invoice | PDF | `/api/v1/invoices/{id}/pdf` | GET |
| Receipt | Kwitansi PDF | `/api/v1/receipts/{id}/pdf` | GET |
| Menu/HPP | Detail menu | `/api/v1/menus/{id}` | GET |
| Menu/HPP | Approval HPP | `/api/v1/menus/{id}/hpp-approval` | POST |
| Bahan/Stok | Bahan | `/api/v1/ingredients` | GET/POST/PATCH |
| Pengeluaran | Pembelian | `/api/v1/purchases` | POST |
| Pengeluaran | Operasional | `/api/v1/expenses` | GET/POST |
| Pengeluaran | OCR | `/api/v1/ocr/receipts` | POST |
| Campaign | Campaign/diskon | `/api/v1/campaigns` | GET/POST/PATCH |
| Kas | Akun kas | `/api/v1/cash-accounts` | GET |
| Kas | Ledger | `/api/v1/cash-accounts/{id}/movements` | GET |
| CSV | Preview | `/api/v1/imports/csv/preview` | POST |
| CSV | Confirm | `/api/v1/imports/csv/confirm` | POST |
| Settings | Pajak | `/api/v1/settings/tax` | GET/PATCH |
| Audit | Log audit | `/api/v1/audit-logs` | GET |
| Agent | Draft | `/api/agent/drafts` | POST |
| Agent | Revise | `/api/agent/drafts/{id}/revise` | POST |
| Agent | Approve | `/api/agent/drafts/{id}/approve` | POST |
| Agent | Cancel | `/api/agent/drafts/{id}/cancel` | POST |

Semua endpoint bisnis memakai Clerk JWT RS256. Operasi tulis yang menghasilkan mutasi memakai `Idempotency-Key`.
