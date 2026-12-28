# API Requirements

## Tujuan

Dokumen ini menjadi jembatan antara React frontend dan Rust backend. API menggunakan HTTP/JSON melalui Axum. Semua endpoint selain endpoint publik dan health check membutuhkan JWT.

## Konvensi

- Base path API bisnis: `/api/v1`
- Pengecualian Agent Rizkia: `/api/agent/drafts`
- Content-Type: `application/json`
- Authentication: `Authorization: Bearer <JWT>`
- ID: UUID atau identifier yang ditetapkan backend
- Waktu: ISO 8601 dalam UTC; frontend menampilkan waktu lokal Indonesia
- Rupiah: integer dalam satuan rupiah, bukan string berformat
- Persentase: angka desimal, frontend melakukan format lokal
- Semua operasi tulis wajib aman terhadap klik ganda/idempotency

## Format response

```json
{
  "success": true,
  "data": {},
  "message": "Request berhasil",
  "request_id": "req_123"
}
```

Error:

```json
{
  "success": false,
  "data": null,
  "message": "Data tidak dapat diproses",
  "errors": [{ "code": "VALIDATION_ERROR", "field": "name", "detail": "Wajib diisi" }],
  "request_id": "req_123"
}
```

## Contoh schema request dan response

Contoh berikut menjadi pola umum. Endpoint lain mengikuti struktur yang sama tanpa perlu menyalin format ini satu per satu.

### Contoh membuat invoice

`POST /api/v1/invoices`

Request:

```json
{
  "customer_id": "customer_demo_001",
  "issued_at": "2026-12-28T09:00:00Z",
  "due_at": "2027-01-04T09:00:00Z",
  "items": [
    {
      "menu_id": "menu_mochi_coklat",
      "quantity": 10,
      "unit_price_rp": 15000,
      "discount_rp": 2000
    }
  ],
  "tax": { "enabled": true, "rate_pct": 11 }
}
```

Response:

```json
{
  "success": true,
  "data": {
    "invoice_id": "inv_2026_014",
    "status": "DRAFT",
    "subtotal_rp": 150000,
    "discount_rp": 20000,
    "tax_rp": 14300,
    "total_rp": 144300
  },
  "message": "Draft invoice berhasil dibuat",
  "request_id": "req_invoice_001"
}
```

### Contoh konfirmasi pembayaran penuh

`POST /api/v1/invoices/{id}/payment`

Header:

```text
Authorization: Bearer <clerk-jwt>
Idempotency-Key: payment-inv-2026-014-001
```

Request:

```json
{
  "payment_method": "TUNAI",
  "cash_account_id": "cash_tunai_demo",
  "paid_at": "2026-12-28T10:00:00Z"
}
```

Response:

```json
{
  "success": true,
  "data": {
    "invoice_id": "inv_2026_014",
    "status": "LUNAS",
    "payment_id": "pay_2026_014",
    "receipt_id": "kw_2026_014",
    "cash_movement_id": "cash_move_2026_014",
    "amount_rp": 144300
  },
  "message": "Pembayaran penuh berhasil dicatat",
  "request_id": "req_payment_001"
}
```

### Contoh draft Agent

`POST /api/agent/drafts`

Request:

```json
{
  "prompt": "Catat pembelian gula 10 kg Rp175.000 dari Kas Tunai",
  "source": "AI"
}
```

Response:

```json
{
  "success": true,
  "data": {
    "draft_id": "draft_purchase_001",
    "version": 1,
    "status": "PENDING_APPROVAL",
    "action": "PURCHASE",
    "summary": {
      "ingredient": "Gula Pasir",
      "quantity": 10,
      "total_rp": 175000,
      "cash_before_rp": 1000000,
      "cash_after_rp": 825000
    },
    "requires_confirmation": true
  },
  "message": "Draft menunggu persetujuan",
  "request_id": "req_agent_001"
}
```

Approval dilakukan pada route yang sudah ditetapkan Rizkia:

```text
POST /api/agent/drafts/{id}/approve
```

### Contoh error konflik versi

```json
{
  "success": false,
  "data": null,
  "message": "Draft sudah berubah dan perlu dimuat ulang",
  "errors": [
    {
      "code": "STALE_DATA",
      "field": "version",
      "detail": "Versi yang dikirim: 1; versi terbaru: 2"
    }
  ],
  "request_id": "req_agent_002"
}
```

### Contoh error authorization

```json
{
  "success": false,
  "data": null,
  "message": "Anda tidak memiliki akses ke profil ini",
  "errors": [
    {
      "code": "FORBIDDEN",
      "field": null,
      "detail": "Profile tidak sesuai dengan sesi Clerk"
    }
  ],
  "request_id": "req_auth_001"
}
```

## Endpoint awal

| Area | Method | Endpoint | Kebutuhan UI |
|---|---|---|---|
| Health | GET | `/health` | Health check |
| Session | GET | `/api/v1/session` | S03–S07; verifikasi sesi Clerk |
| Profile | GET/PATCH | `/api/v1/profile` | Profil kedai dan pengaturan umum |
| Dashboard | GET | `/api/v1/dashboard/summary` | S08–S12 |
| Notifications | GET | `/api/v1/notifications` | Bell dan alert dashboard |
| Search | GET | `/api/v1/search` | Pencarian mitra, invoice, bahan |
| Cash | GET | `/api/v1/cash-accounts` | S47–S50 |
| Cash | GET | `/api/v1/cash-accounts/{id}/movements` | Ledger kas |
| Invoice | GET/POST | `/api/v1/invoices` | S39–S46 |
| Invoice | GET | `/api/v1/invoices/{id}` | Detail invoice dan PDF |
| Invoice | POST | `/api/v1/invoices/{id}/payment` | Pembayaran penuh |
| Invoice | POST | `/api/v1/invoices/{id}/cancel` | Pembatalan invoice |
| Invoice | GET | `/api/v1/invoices/{id}/pdf` | Preview/download invoice PDF |
| Receipt | GET | `/api/v1/receipts/{id}/pdf` | Preview/download kwitansi PDF |
| Mitra/Customer | GET/POST/PATCH | `/api/v1/partners?role=customer` | S13–S18, pelanggan |
| Supplier | GET/POST/PATCH | `/api/v1/partners?role=supplier` | Tempat/organisasi sumber pengeluaran |
| Ingredient | GET/POST/PATCH | `/api/v1/ingredients` | S19–S24, bahan dan stok |
| Ingredient | GET | `/api/v1/ingredients/{id}/price-history` | Riwayat harga |
| Purchase | POST | `/api/v1/purchases` | Pembelian bahan |
| Expense | GET/POST | `/api/v1/expenses` | Pengeluaran operasional |
| Menu/HPP | GET | `/api/v1/menus` | S25–S31, katalog menu |
| Menu/HPP | GET | `/api/v1/menus/{id}` | Detail menu dan resep |
| HPP | POST | `/api/v1/menus/{id}/hpp-approval` | Persetujuan HPP dasar |
| Campaign | GET/POST/PATCH | `/api/v1/campaigns` | S47–S50, campaign/diskon |
| Tax | GET/PATCH | `/api/v1/settings/tax` | Pajak opsional |
| Settings | GET/PATCH | `/api/v1/settings` | Tema dan pengaturan kedai |
| OCR | POST | `/api/v1/ocr/receipts` | S32–S38, upload dan draft bon |
| CSV | POST | `/api/v1/imports/csv/preview` | S51–S55, preview CSV |
| CSV | POST | `/api/v1/imports/csv/confirm` | Konfirmasi CSV |
| Audit | GET | `/api/v1/audit-logs` | Audit read-only |
| VOA | POST | `/api/agent/drafts` | S56–S62 |

## Lifecycle draft Agent

Route agent mengikuti kontrak Rizkia yang sudah masuk ke `main` dan menjadi pengecualian dari prefix bisnis `/api/v1`.

```text
POST /api/agent/drafts
POST /api/agent/drafts/{id}/revise
POST /api/agent/drafts/{id}/approve
POST /api/agent/drafts/{id}/cancel
```

Semua aksi draft memerlukan JWT Clerk yang valid, `profile_id` dari sesi, versi draft, dan `Idempotency-Key` untuk aksi mutasi. Draft hanya mengubah database setelah `approve` berhasil.

Agent harus membedakan `customer` dan `supplier`: pencarian customer digunakan untuk invoice, sedangkan supplier digunakan untuk pembelian atau pengeluaran.

## Session dan refresh token

Clerk mengelola login, session, logout, dan refresh token. Backend Rust tidak menyediakan endpoint login atau refresh token sendiri. Endpoint `/api/v1/session` hanya membaca identitas hasil verifikasi JWT Clerk dan profile yang terkait.

## Aturan transaksi penting

1. Pembayaran penuh invoice harus atomik: payment, cash movement, status `LUNAS`, dan receipt dibuat dalam satu transaksi database.
2. `Idempotency-Key` wajib digunakan untuk pembayaran, pembelian, approval HPP, dan konfirmasi import.
3. Pembatalan draft tidak boleh menghasilkan mutasi kas atau stok.
4. Invoice historis tidak boleh berubah ketika harga jual atau HPP aktif berubah.
5. Persetujuan AI/OCR/CSV selalu dimulai dari draft dan tidak mengubah data sebelum konfirmasi pengguna.
6. Jika versi data sudah berubah, backend mengembalikan `STALE_DATA` dan tidak melakukan mutasi.

## Error code minimum

`AUTH_INVALID`, `AUTH_EXPIRED`, `FORBIDDEN`, `VALIDATION_ERROR`, `DATA_UNAVAILABLE`, `AI_UNAVAILABLE`, `AMBIGUOUS_DATA`, `RECIPE_REQUIRED`, `UNIT_MISMATCH`, `INSUFFICIENT_CASH`, `DUPLICATE_REQUEST`, `STALE_DATA`, `PLAN_EXPIRED`, `INVALID_PRICE`, `IN_USE`.

