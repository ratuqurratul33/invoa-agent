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

## Kontrak v1 untuk implementasi

[Matrix](endpoint-matrix.md) merangkum rute. Dokumen ini menetapkan payload dan perilaku. Daftar ini mencakup target v1, termasuk fitur yang belum terhubung di React.

### Identitas dan retry

Untuk master data, akses profil yang ditolak menghasilkan HTTP 403 `FORBIDDEN`. Pencarian ID di dalam profil aktif yang tidak menemukan data menghasilkan HTTP 404 `NOT_FOUND`, termasuk ID yang hanya ada di kedai lain. Server tidak mengungkap kepemilikan ID tersebut.

Nama master data dibersihkan dari spasi tepi dan dibatasi 120 karakter. POST menu boleh tanpa resep. PATCH /api/v1/menus/recipe wajib memuat minimal satu bahan aktif dengan kuantitas positif. Daftar menu menampilkan jumlah bahan gabungan hingga tiga angka desimal. Penggantian resep hanya berlaku pada menu yang dipilih.

Kirim `Authorization: Bearer <clerk-jwt>` untuk semua endpoint terlindungi. Semua POST dan PATCH yang mengubah data wajib menyertakan `Idempotency-Key`. FE membuat satu UUID per aksi, mengunci klik ganda, dan memakai kembali key serta payload asli ketika respons hilang. Server memeriksa izin sebelum replay. Dalam cakupan `(profile_id, operasi, idempotency_key)`, bandingkan target dan isi request. Permintaan identik mengembalikan hasil tersimpan, perbedaan menghasilkan HTTP 409 `DUPLICATE_REQUEST`. Serialisasi request bersamaan agar hanya satu yang menulis.

PATCH partners, ingredients, campaigns, menus dan menus/recipe membawa `id` di body. Untuk resep, gunakan ID menu. Contoh nonaktifkan menu tanpa menghapus riwayat dengan `PATCH /api/v1/menus` dan `{"id":"menu_001","active":false}`. Profil dan settings mengikuti sesi.

### Invoice dan kas

- `POST /invoices` menerbitkan langsung sebagai `unpaid`. Untuk draft yang sudah punya ID, gunakan `POST /invoices/{id}/issue`. Keduanya mengurangi stok sekali tanpa menambah kas. Jangan panggil keduanya untuk penjualan yang sama. Gunakan [kontrak draft dan penyerahan](#aturan-invoice-v1).
- `POST /invoices/{id}/payment` hanya untuk pembayaran penuh invoice `unpaid` setelah uang diterima. Tambah kas dan buat kwitansi sekali, ubah status ke `paid` tanpa mengurangi stok lagi.
- `POST /invoices/cash-sale` wajib membawa `customer_id`, `cash_account_id`, `payment_method` (`TUNAI`, `TRANSFER`, `EWALLET`) dan `items` tidak kosong seperti contoh invoice. Diskon opsional mengikuti `discount_rp` per unit pada item, pajak opsional melalui `tax`. Jalankan helper penerbitan dan pembayaran dalam satu transaksi DB. Simpan invoice, kurangi stok, catat payment dan mutasi kas, terbitkan kwitansi dan hasilkan status `paid`. Rollback seluruhnya bila satu langkah gagal.
- `POST /invoices/{id}/cancel` mengubah `draft` tanpa mutasi atau `unpaid` sebelum penyerahan dengan pengembalian stok sekali menjadi `cancelled`. Tolak pembatalan `paid` dan pembatalan ulang dengan key baru. Tampilan status berturut-turut untuk `draft/unpaid/paid/cancelled` adalah Draft, Belum Dibayar, Lunas, Dibatalkan.
- `GET /api/v1/invoices?page=1&limit=10` menerima filter `status` dan pencarian `q`. Filter sebelum pagination, urut terbaru dengan ID sebagai pemecah seri. Default halaman 1 dan limit 10. Tolak parameter non-integer, page < 1 atau limit di luar 1–100 dengan `VALIDATION_ERROR`. Contoh isi `data` saat kosong adalah `{"items":[],"page":1,"limit":10,"total_items":0,"total_pages":0}`. Batas 100 berlaku pada ukuran halaman.

### Approval HPP

Gunakan `POST /api/v1/menus/{id}/hpp-approval` dengan dua varian terpisah. Validasi izin, hubungan bahan dengan menu, dan versi objek yang disetujui sebelum menulis. Versi berbeda menghasilkan `STALE_DATA` tanpa mutasi.

- `{"approval_type":"base_price","ingredient_id":"ing_001","expected_version":2}` menyetujui harga beli yang ditinjau pada versi bahan tersebut. Berlaku untuk seluruh menu pemakai bahan dalam profil yang sama. Harga jual tetap.
- `{"approval_type":"selling_price","selling_price_rp":20000,"expected_version":2}` mengubah harga jual menu yang dituju saja. Riwayat invoice tetap untuk kedua aksi.

Gunakan satuan dasar `g`, `ml`, `pcs`, rupiah integer untuk nominal transaksi dan presisi tetap untuk biaya per satuan serta persentase. Konfirmasi pembulatan akhir bersama Raka sebelum membakukan hasil.

## Contoh schema request dan response

Contoh berikut menjadi pola umum. Endpoint lain mengikuti struktur yang sama tanpa perlu menyalin format ini satu per satu.

### Contoh membuat invoice

`POST /api/v1/invoices` dengan kedua header wajib di bawah.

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
      "price_version": 1,
      "discount_source": "manual",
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
    "status": "unpaid",
    "subtotal_rp": 150000,
    "discount_rp": 20000,
    "tax_rp": 14300,
    "total_rp": 144300
  },
  "message": "Invoice berhasil diterbitkan",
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
    "status": "paid",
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

1. Pembayaran penuh invoice harus atomik: payment, cash movement, status `paid`, dan receipt dibuat dalam satu transaksi database.
2. `Idempotency-Key` wajib digunakan untuk semua mutasi, termasuk PATCH, konfirmasi dan aksi Agent.
3. Pembatalan draft tidak boleh menghasilkan mutasi kas atau stok.
4. Invoice historis tidak boleh berubah ketika harga jual atau HPP aktif berubah.
5. Persetujuan AI/OCR/CSV selalu dimulai dari draft dan tidak mengubah data sebelum konfirmasi pengguna.
6. Jika versi data sudah berubah, backend mengembalikan `STALE_DATA` dan tidak melakukan mutasi.

## Error code minimum

`AUTH_INVALID`, `AUTH_EXPIRED`, `FORBIDDEN`, `VALIDATION_ERROR`, `DATA_UNAVAILABLE`, `AI_UNAVAILABLE`, `AMBIGUOUS_DATA`, `RECIPE_REQUIRED`, `UNIT_MISMATCH`, `INSUFFICIENT_CASH`, `DUPLICATE_REQUEST`, `STALE_DATA`, `PLAN_EXPIRED`, `INVALID_PRICE`, `IN_USE`.

## Aturan invoice v1

Semua rute di bawah memakai prefix `/api/v1`. Semua POST memerlukan Bearer JWT dan Idempotency-Key. Identitas usaha berasal dari server. ID di luar profil menghasilkan 404. Akses profil ditolak menghasilkan 403.

| Aksi | Request | Dampak |
|---|---|---|
| POST /invoices/drafts | Payload pembuatan, minimal satu pelanggan dan satu item | Nomor dialokasikan, status draft, tanpa stok atau kas. Menu belum punya resep boleh disimpan. |
| POST /invoices | Payload pembuatan | Terbit sebagai unpaid, kurangi stok satu kali. |
| POST /invoices/{id}/issue | {} | Validasi ulang draft termasuk harga dan campaign, lalu terbitkan. |
| POST /invoices/{id}/deliver | {} | Hanya unpaid atau paid, simpan delivered_at dari server sekali. Tidak mengubah kas, stok atau status pembayaran. |
| POST /invoices/{id}/payment | cash_account_id, payment_method, paid_at | Bayar penuh satu kali, tambah kas dan buat kwitansi. |
| POST /invoices/cash-sale | Payload pembuatan dan akun serta metode pembayaran | Setelah uang diterima, terbitkan dan bayar dalam satu transaksi. |
| POST /invoices/{id}/cancel | {} | Draft atau unpaid sebelum diserahkan. Pulihkan stok dari mutasi asli jika sudah terbit. |

Invoice historis hanya dibaca. Pembuatan draft manual terpisah dari draft AI. Pengeditan draft tersimpan belum ditetapkan. Kirim waktu ISO 8601 dengan offset. Tanggal bisnis mengikuti Asia/Jakarta. Jatuh tempo minimal tanggal terbit. Langsung lunas jatuh tempo saat terbit. Nomor per usaha dan bulan, misalnya INV-202701-0001 (prefix profil) dan KWT-202701-0001. Nomor batal tidak didaur ulang.

### Perhitungan penjualan

- Setiap item memuat menu_id, quantity berupa porsi bulat positif, unit_price_rp, price_version, discount_source dan discount_rp per unit. Cocokkan harga dan versi dengan server. Harga berubah menghasilkan 409 STALE_DATA. Jangan mengganti harga tanpa persetujuan pengguna.
- Sumber diskon none bernilai nol, manual menggantikan campaign, campaign wajib menyertakan campaign_id yang aktif untuk menu dan nilai sesuai database. Tidak boleh menumpuk atau melebihi harga satuan.
- Hitung ulang subtotal dan diskon di server. Pajak opsional dari tax.enabled dan tax.rate_pct (0–100, maksimal dua desimal). Bulatkan pajak atas nilai setelah diskon ke rupiah terdekat, setengah ke atas. Total harus positif.
- Jumlahkan kebutuhan tiap bahan dari seluruh resep sebelum pembulatan tiga desimal. Tolak penerbitan bila resep kosong, bahan nonaktif atau stok kurang. Pembayaran tidak memotong stok lagi.
- TUNAI memakai akun cash, TRANSFER memakai bank, EWALLET memakai ewallet. Akun harus aktif dan milik profil yang sama. QRIS mengikuti jenis akun penerima.
- GET /invoices/{id}/pdf dan GET /receipts/{id}/pdf menghasilkan application/pdf saat diminta. Header Content-Disposition menyertakan nama aman. Invoice memakai INV_SAL_{prefix}_{tahun}_{urutan}_{hari tanggal bulan}.pdf, misalnya INV_SAL_INV_2026_0053_Sabtu 12 Des.pdf. Kwitansi memakai KWT dan nomor kwitansi. Format A4 putih, status draft atau dibatalkan terlihat jelas, kwitansi hanya untuk pembayaran berhasil.
