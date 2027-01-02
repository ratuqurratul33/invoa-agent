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
    "kind": "draft",
    "draft": {
      "id": "draft_purchase_001",
      "version": 1,
      "status": "awaiting_approval",
      "action": "prepare_purchase_draft",
      "title": "Pembelian bahan",
      "summary": "2026-12-26 · Kas Tunai · 10 kg Gula Pasir · Rp175000",
      "amount_rp": 175000,
      "quantity": 10,
      "unit": "kg",
      "impact": {
        "cash_before_rp": 1000000,
        "cash_after_rp": 825000,
        "stock_before_base": 5000,
        "stock_after_base": 15000,
        "stock_unit": "g",
        "requires_separate_hpp_approval": true
      },
      "steps": [
        {
          "tool": "prepare_purchase_draft",
          "label": "Validasi transaksi",
          "source": "Database profil aktif",
          "status": "done"
        }
      ],
      "payload": {
        "cash_account": "cash_001",
        "ingredient_id": "ing_001",
        "quantity": 10,
        "unit": "kg",
        "total_price_rp": 175000
      }
    }
  },
  "message": "Berhasil.",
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

## Lifecycle draft Agent

Route agent mengikuti kontrak Rizkia yang sudah masuk ke `main` dan menjadi pengecualian dari prefix bisnis `/api/v1`.

```text
POST /api/agent/drafts
POST /api/agent/drafts/{id}/revise
POST /api/agent/drafts/{id}/approve
POST /api/agent/drafts/{id}/cancel
```

Semua aksi draft memerlukan JWT Clerk yang valid, `profile_id` dari sesi, dan `Idempotency-Key`. Server membuat draft pada versi 1. Revisi, persetujuan dan pembatalan wajib menyertakan `expected_version`. Pembuatan dan revisi menyimpan pratinjau, audit dan hasil replay. Kas, stok dan transaksi bisnis hanya berubah setelah persetujuan berhasil. Lihat [kontrak implementasi Agent](agent-integration.md).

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

Invoice historis hanya dibaca kecuali pelunasan penuh invoice `unpaid`. Pertahankan `is_historical`, catat pembayaran baru, mutasi masuk, saldo, kwitansi dan status `paid` secara atomik. Jangan jalankan penerbitan atau perubahan stok. Invoice yang sudah lunas saat impor tidak memicu pembayaran. Pembuatan draft manual terpisah dari draft AI. Pengeditan draft tersimpan belum ditetapkan. Kirim waktu ISO 8601 dengan offset. Tanggal bisnis mengikuti Asia/Jakarta. Jatuh tempo minimal tanggal terbit. Langsung lunas jatuh tempo saat terbit. Nomor per usaha dan bulan, misalnya INV-202701-0001 (prefix profil) dan KWT-202701-0001. Nomor batal tidak didaur ulang.

### Perhitungan penjualan

- Setiap item memuat menu_id, quantity berupa porsi bulat positif, unit_price_rp, price_version, discount_source dan discount_rp per unit. Cocokkan harga dan versi dengan server. Harga berubah menghasilkan 409 STALE_DATA. Jangan mengganti harga tanpa persetujuan pengguna.
- Sumber diskon none bernilai nol, manual menggantikan campaign, campaign wajib menyertakan campaign_id yang aktif untuk menu dan nilai sesuai database. Tidak boleh menumpuk atau melebihi harga satuan.
- Hitung ulang subtotal dan diskon di server. Pajak opsional dari tax.enabled dan tax.rate_pct (0–100, maksimal dua desimal). Bulatkan pajak atas nilai setelah diskon ke rupiah terdekat, setengah ke atas. Total harus positif.
- Jumlahkan kebutuhan tiap bahan dari seluruh resep sebelum pembulatan tiga desimal. Tolak penerbitan bila resep kosong, bahan nonaktif atau stok kurang. Pembayaran tidak memotong stok lagi.
- TUNAI memakai akun cash, TRANSFER memakai bank, EWALLET memakai ewallet. Akun harus aktif dan milik profil yang sama. QRIS mengikuti jenis akun penerima.
- GET /invoices/{id}/pdf dan GET /receipts/{id}/pdf menghasilkan application/pdf saat diminta. Header Content-Disposition menyertakan nama aman. Invoice memakai INV_SAL_{prefix}_{tahun}_{urutan}_{hari tanggal bulan}.pdf, misalnya INV_SAL_INV_2026_0053_Sabtu 12 Des.pdf. Kwitansi memakai KWT dan nomor kwitansi. Format A4 putih, status draft atau dibatalkan terlihat jelas, kwitansi hanya untuk pembayaran berhasil.

## Dashboard dan laporan arus kas v1

Semua rute baca memakai Bearer JWT, profil dari sesi server, dan respons privat tanpa cache. JSON memakai envelope standar. Periode inklusif menurut Asia/Jakarta, tanggal berbentuk YYYY-MM-DD. Tanpa filter, ambil tanggal 1 bulan berjalan sampai hari ini. Jika hanya end_date diberikan, mulai tanggal 1 bulan tersebut. Jika hanya start_date diberikan, akhiri hari ini. Tanggal tidak valid, urutan terbalik atau parameter yang tidak dikenal menghasilkan 400 VALIDATION_ERROR.

### GET /api/v1/dashboard/summary

Contoh permintaan `GET /api/v1/dashboard/summary?start_date=2030-05-01&end_date=2030-05-31`.

| Field data | Perhitungan |
|---|---|
| total_cash_rp | Saldo terkini seluruh akun profil dari cash_accounts.balance_rp, tanpa filter periode |
| received_revenue_rp | Jumlah payments.amount_rp berdasarkan paid_at, termasuk pelunasan baru atas tagihan impor. Saldo awal dan impor lunas tidak menghasilkan pemasukan |
| total_expenses_rp, expense_count | Nilai dan jumlah expenses serta purchases nonhistoris menurut expense_date dan purchase_date. Pembelian merupakan pengeluaran kas. HPP penjualan dihitung terpisah |
| net_cash_flow_rp | Masuk dikurangi keluar dari mutasi berdasarkan occurred_at. Bisa berbeda dengan selisih pemasukan dan pengeluaran jika tanggal pencatatan berbeda atau ada penyesuaian |
| invoices | Jumlah status terkini draft, unpaid, paid, cancelled, nilai outstanding_rp dari unpaid, serta overdue sebagai bagian unpaid yang jatuh tempo sebelum hari ini |
| cash_flow | Tujuh hari kalender sampai end_date, urut naik, termasuk hari tanpa transaksi. Setiap elemen memuat date, cash_in_rp, cash_out_rp |
| start_date, end_date, updated_at | Periode efektif dan waktu pengambilan data |

### GET /api/v1/notifications

Tanpa parameter. data.items dihitung ulang per permintaan dan memuat kind, ref_id, label, due_date yang boleh null. Invoice unpaid menghasilkan overdue jika lewat tenggat atau due_soon untuk hari ini hingga tiga hari ke depan. Bahan aktif menghasilkan out_of_stock jika habis, low_stock jika positif sampai batas minimum, price_changed jika harga beli terakhir berbeda dari dasar. Menu tersedia yang memakai bahan tersebut menghasilkan satu hpp_review per menu. Peringatan tidak menyetujui harga, tidak disimpan dan menghilang setelah kondisi selesai.

### GET /api/v1/reports/cash-flow dan GET /api/v1/reports/cash-flow/export

Kedua rute menerima start_date, end_date dan cash_account_id opsional. Tanpa akun, gabungkan semua akun profil. Akun asing atau tidak ada menghasilkan 404. Ekspor mewajibkan format=csv atau format=pdf dan mengirim attachment. Contoh `GET /api/v1/reports/cash-flow/export?format=pdf&cash_account_id=kas&start_date=2030-05-01&end_date=2030-05-31`.

- data memuat business_name, account_name, start_date, end_date, updated_at, ringkasan rupiah dan items. Rincian memuat id, date WIB, created_at, account_id, account_name, direction, amount_rp, label, source, source_type dan ref_id.
- opening_balance_rp menghitung saldo awal akun yang sudah ada pada hari pertama ditambah mutasi bersih sebelumnya. new_account_balance_rp memisahkan saldo awal akun yang dibuka sesudah hari pertama sampai akhir periode. Abaikan mutasi opening_balance agar saldo tidak ganda.
- net_cash_flow_rp = cash_in_rp − cash_out_rp. closing_balance_rp = opening_balance_rp + new_account_balance_rp + net_cash_flow_rp. Laporan laba rugi di luar v1.
- CSV mengutip teks, menggandakan tanda kutip, meratakan karakter kontrol baris dan menambahkan apostrof untuk awalan rumus termasuk setelah spasi. PDF memakai helper dokumen invoice, ringkasan dan nomor halaman.

## Campaign, pengaturan dan audit v1

Semua rute memakai sesi terverifikasi dan profil pemilik dari server. Semua POST/PATCH memakai Idempotency-Key, transaksi bersama, dan audit. Klien tidak mengirim profile_id. ID lintas profil menghasilkan 404. Gunakan 400 VALIDATION_ERROR untuk field atau nilai tidak valid.

### GET, POST dan PATCH /api/v1/campaigns

Contoh POST untuk satu menu dengan diskon tetap per unit.

~~~json
{"name":"Promo Pekan Pertama","menu_id":"menu_001","discount_rp":2000,"start_date":"2027-01-01","end_date":"2027-01-07"}
~~~

- Nama wajib, maksimal 120 karakter. Menu harus tersedia dalam profil. Diskon rupiah integer dari 100 sampai harga jual satuan. Total akhir invoice tetap wajib positif.
- Periode YYYY-MM-DD inklusif WIB. Awal tidak melewati akhir. POST mengaktifkan campaign kecuali active=false. PATCH parsial wajib menyertakan id di body, misalnya `{"id":"promo_001","active":false}`.
- Pemeriksaan overlap dilakukan setelah penguncian profil, termasuk pembuatan bersamaan dan aktivasi ulang. Dua campaign diaktifkan untuk menu yang sama dengan tanggal bersinggungan ditolak dengan 409 CAMPAIGN_OVERLAP. Dua periode yang berbagi satu hari juga bertabrakan. Menu berbeda boleh bersamaan.
- GET mengembalikan data.items dengan id, field POST, active dan status. active adalah sakelar pemilik. status efektif berupa scheduled, active, inactive atau ended. Database tetap memakai draft untuk nonaktif, active untuk diaktifkan, serta ended untuk yang diakhiri. Kedaluwarsa dihitung saat dibaca tanpa worker.
- Hanya status efektif active boleh digunakan. Tanggal invoice dan tanggal aktual WIB harus masuk periode. Saat menerbitkan draft, validasi ulang status, periode, menu dan diskon. Perubahan yang membuat draft kedaluwarsa menghasilkan 409 STALE_DATA. Diskon manual menggantikan campaign. Invoice lama tetap menggunakan nilai saat terbit.

### GET dan PATCH /api/v1/settings serta /api/v1/settings/tax

GET settings memakai bentuk data GET profile. GET settings/tax mengembalikan tax_enabled, tax_pct dan tax_name. PATCH settings mendukung name, business_phone, address, invoice_prefix dan pengaturan pajak dalam satu transaksi. PATCH settings/tax khusus tax_enabled dan tax_pct. Respons PATCH berisi pengaturan pajak terkini. Muat ulang profil setelah sukses.

~~~json
{"name":"Kedai Mochi","invoice_prefix":"INV","tax_enabled":true,"tax_pct":11.25}
~~~

Tarif angka 0–100 persen dengan maksimal dua desimal. Jika invoice baru tidak menyertakan objek tax, backend memakai default profil. Kirim `{"tax":{"enabled":false}}` untuk menonaktifkan pada satu invoice. Dasar pajak adalah nilai sesudah diskon per item. Bulatkan ke rupiah terdekat, setengah ke atas. Perubahan default tidak menghitung ulang draft atau invoice tersimpan.

### GET /api/v1/audit-logs

Contoh `GET /api/v1/audit-logs?page=1&limit=20&start_date=2027-01-01&end_date=2027-01-31&action=POST%20campaigns`.

- Hanya baca untuk pemilik profil. Filter action sama persis dan tanggal WIB inklusif. page minimal 1. limit default 20, rentang 1–100. Urut terbaru lalu ID untuk hasil stabil.
- data memuat items, page, limit, total_items, total_pages. Setiap baris hanya berisi id, actor, source, action, detail dan created_at. Detail merangkum jenis entitas dan hasil. Jangan tampilkan payload sebelum/sesudah, alasan internal, token, kredensial atau trace_id.

## Impor CSV dan OCR v1

Seluruh operasi di [matrix](endpoint-matrix.md) memakai JWT Clerk, profil pemilik dari server, dan Idempotency-Key unik per aksi (1–128 karakter ASCII terlihat tanpa spasi). Ulangi key hanya untuk permintaan identik. Respons mengikuti envelope API. Gunakan UUID yang dikembalikan server. Koreksi, batal dan konfirmasi memerlukan expected_version. Unggah dan koreksi tidak mengubah transaksi usaha. Pengguna harus meninjau versi terbaru sebelum konfirmasi.

### CSV

1. POST /api/v1/imports/csv/preview dalam multipart/form-data berisi file dan dataset. CSV UTF-8 hingga 1 MiB, 100 baris data dan 24 kolom. Dataset v1 adalah customer, material, recipe, invoice dan expense. Impor supplier terpisah, saldo awal, arsip laporan dan pembelian bahan historis khusus masih masuk backlog produk.
2. Untuk expense, kirim cash_account_id jika tersedia beberapa akun. Gunakan rekening ini untuk baris tanpa Kas. Default expense_mode adalah historical. Pilih current_transaction secara eksplisit untuk mencatat transaksi baru. Baris dengan nama akun mengikuti akun yang berhasil dipetakan.
3. Periksa data.batch_id, version, profile_id, dataset, headers, mapping, mapping_source, rows, summary dan impact. Tampilkan valid, duplicate dan error terpisah. Mode historical tidak mengurangi saldo. Untuk transaksi baru tampilkan nominal sebelum dan sesudah per akun.
4. PATCH /api/v1/imports/csv/preview mengembalikan preview versi baru. Indeks kolom dimulai dari 0 dan nomor baris data dari 1. Nilai mapping null melepas kolom. Berikut contoh struktur revisi.

~~~json
{
  "batch_id": "be9521f3-c567-47aa-a96d-9ddcf08ab5b5",
  "expected_version": 1,
  "patch": {
    "mapping": {"Biaya": 0, "Total": 2},
    "row_edits": {"1": {"Biaya": "Listrik"}},
    "expense_mode": "current_transaction"
  }
}
~~~

5. POST /api/v1/imports/csv/confirm atau /api/v1/imports/csv/cancel hanya membawa batch_id dan expected_version. Konfirmasi hanya memproses baris valid dan mensyaratkan minimal satu baris valid. Kegagalan database membatalkan seluruh transaksi. Hasil sukses mencantumkan imported_count, duplicate_count dan error_count. Invoice CSV selalu historis. Impor invoice lunas tidak membuat penerimaan kas atau mutasi stok.

### Bon OCR

1. POST /api/v1/ocr/receipts menerima multipart file JPEG, PNG atau WebP hingga 5 MiB, dan cash_account_id. Server memeriksa tipe file dan dekode gambar sebelum memanggil ekstraktor. Batas implementasi 8192 piksel per sisi, 16 juta piksel dan anggaran dekoder 96 MiB. Draft memuat id, version, status awaiting_approval, data bon, warnings, uncertain_fields, needs_correction dan impact.
2. PATCH /api/v1/ocr/receipts memakai id pada body. Jumlah dinyatakan dalam perseribu satuan. Contoh berikut berarti 10 kg.

~~~json
{
  "id": "1f7d017e-1c9f-451f-8a64-19d571754b9b",
  "expected_version": 1,
  "patch": {
    "supplier_id": "supplier_01",
    "ingredient_id": "gula",
    "quantity_scaled": 10000,
    "unit": "kg",
    "total_price_rp": 175000,
    "cash_account_id": "kas",
    "receipt_date": "2026-12-24",
    "receipt_number": "TBJ-20261224-01"
  }
}
~~~

3. Tinjau ulang selisih total, stok dan saldo. POST /api/v1/ocr/receipts/{id}/confirm atau /cancel menerima hanya expected_version di body. Konfirmasi membuat pembelian, mengurangi kas, menambah stok dan memperbarui harga beli terakhir. Harga dasar HPP tetap memerlukan persetujuan terpisah.

### Masa berlaku dan kegagalan

- Preview berlaku 24 jam sejak dibuat. Koreksi tidak memperpanjang batas. Versi usang, dibatalkan atau sudah lewat batas menghasilkan 409 STALE_DATA. Akses ID milik profil lain menghasilkan 404. Gunakan preview baru jika versi tidak bisa dipulihkan.
- 409 DUPLICATE_REQUEST menandakan key konflik atau file sudah diimpor. Nomor bon duplikat menggunakan 409 DUPLICATE_RECEIPT. 409 INSUFFICIENT_CASH menandakan saldo tidak cukup. 400 NEEDS_CORRECTION memerlukan pemeriksaan input atau akun. Ukuran file berlebih menghasilkan 413.
- Tanpa penyedia OCR, respons untuk gambar valid adalah 503 OCR_UNAVAILABLE. Tetap sediakan pembelian manual. Tidak ada foto sintetis sebagai pengganti hasil produksi.

## Integrasi v1 setelah migration 0008

- GET /api/v1/search?q=tepung mencari bagian nama mitra, nama bahan atau nomor invoice tanpa membedakan kapital. Hasil data.items berisi id, kind (partner, ingredient atau invoice) dan label. Hanya profil aktif dari sesi yang digunakan. Parameter kosong atau tidak dikenal menghasilkan 400. Hasil diurutkan menurut label, jenis dan ID.
- POST /api/v1/purchases dan konfirmasi OCR menyimpan receipt_number opsional. Nomor yang tidak kosong memerlukan supplier aktif, tanpa karakter kontrol dan maksimal 64 byte setelah trim. Pengecekan duplikat mengabaikan kapital dan spasi luar dalam pasangan profil dan supplier. Duplikat menghasilkan 409 DUPLICATE_RECEIPT. Format atau supplier kosong untuk bon bernomor menghasilkan 400 VALIDATION_ERROR. Retry identik dengan key yang sama mengembalikan hasil awal. Bon lama yang hanya tersimpan di notes perlu diperiksa sebelum rollout.
- Tanggal pembelian dan biaya operasional menentukan tanggal mutasi kas WIB. Tanggal kalender tidak valid, harga satuan yang membulat menjadi nol pada empat desimal, dan takaran per porsi yang membulat menjadi nol pada tiga desimal ditolak dengan 400 VALIDATION_ERROR.
- GET profil tanpa kepemilikan menghasilkan 403. Resource asing atau target approval nonaktif menghasilkan 404. PATCH mitra dengan string kosong pada email, address atau note menghapus nilai itu. Field yang tidak dikirim dipertahankan.
- Kuota per sub Clerk dan per proses menggunakan jendela 60 detik. API_REQUESTS_PER_MINUTE mengatur pembacaan umum (120), MUTATION_REQUESTS_PER_MINUTE untuk operasi tulis (60), OCR_REQUESTS_PER_MINUTE untuk unggah dan revisi bon (10), CSV_REQUESTS_PER_MINUTE untuk unggah dan revisi preview (10), EXPORT_REQUESTS_PER_MINUTE untuk ekspor arus kas (10). Pemanggilan model baru juga dibatasi AGENT_REQUESTS_PER_MINUTE (10). Kelebihan batas menghasilkan 429 RATE_LIMITED. Unduhan PDF invoice dan kwitansi mengikuti kuota baca.
