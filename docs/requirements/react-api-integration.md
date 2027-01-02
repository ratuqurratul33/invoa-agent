# React API Integration Requirements

## Prinsip

React mengelola tampilan dan interaksi. Rust API mengelola validasi, business logic, keamanan, perhitungan uang, dan database. React tidak pernah mengakses Neon PostgreSQL secara langsung.

## Struktur integrasi

```text
pages/components
        ↓
hooks/stores
        ↓
services/api-client
        ↓ HTTP + Clerk JWT RS256
Rust Axum API
```

## Aturan client

- Base URL dibaca dari `VITE_API_BASE_URL`.
- Satu API client menangani header, JSON parsing, timeout, dan mapping error.
- Clerk session/token dikelola oleh Clerk; JWT tidak ditulis ke source code atau URL.
- Frontend tidak memanggil endpoint refresh token backend.
- Request yang mengubah data memakai `Idempotency-Key`.
- Tombol `Simpan`, `Bayar`, `Terbitkan`, dan `Konfirmasi` langsung disabled saat request berjalan.

## Mapping UI

| UI | Service API | State wajib |
|---|---|---|
| M04 Dashboard | `GET /dashboard/summary` | loading, empty, error, success |
| M07 Invoice | `GET /invoices` | filter, pagination, empty, error |
| M08 Form Invoice | `POST /invoices` | validation, processing, success, error |
| M09 Pembayaran | `POST /invoices/{id}/payment` | disabled, duplicate-safe, success, error |
| M11/M12 HPP | menu detail + approval | active, simulation, stale, success |
| M15 OCR | upload + preview + confirm | scanning, ambiguous, correction, error |
| M16 CSV | preview + confirm | valid, duplicate, failed, cancelled |
| M05/M06 VOA | thread message | thinking, draft, approval, unavailable |

## Mapping error

React menampilkan pesan ramah pengguna berdasarkan `errors[].code`, tetapi menyimpan `request_id` untuk debugging. Error `STALE_DATA` meminta reload; `INSUFFICIENT_CASH` menampilkan saldo yang dibutuhkan; `AI_UNAVAILABLE` menawarkan form manual.

## Design system

Implementasi frontend mengikuti token dari `MOBILE-DESIGN-SYSTEM-AND-PROMPTS-INVOA.md`: Royal Cobalt, Deep Indigo, Sky Cyan, Warm Mustard Gold, typography Plus Jakarta Sans, tap target minimum 44px, dan validasi mobile 390×844 serta 360×800.

## Transisi ke kontrak v1

- Salma dan Raka perlu mengganti pengambilan seluruh halaman di `readInvoices()` dengan permintaan per halaman berisi `page`, `limit`, `status` dan `q` sesuai kebutuhan. Reset ke halaman 1 saat filter berubah. Pakai `total_items` dan `total_pages` dari server setelah normalisasi. Terima hasil kosong dan hilangkan batas Zod 100 halaman saat transisi. Jangan memotong hasil dua kali. Periksa pemakai lain dari daftar invoice agar ringkasan tetap lengkap.
- Pisahkan simpan draft dari terbit langsung. Jangan mengirim aksi simpan draft ke POST penerbitan. Hubungkan penerbitan draft, cash-sale dan penambahan menu ke [matrix](endpoint-matrix.md). Form tambah menu saat ini memakai store lokal. Pastikan ID menu dan versi bahan/menu sampai ke aksi approval yang sesuai.
- Gunakan satu UUID per aksi mutasi, simpan bersama payload sampai hasil pasti dan gunakan ulang saat retry. Muat ulang saldo, stok dan invoice setelah sukses.

## Invoice dan kwitansi v1

Kirim issueNow=false ke POST /invoices/drafts, langsung lunas ke POST /invoices/cash-sale dan terbit langsung ke POST /invoices. Kirim price_version serta sumber diskon. Gunakan ID kwitansi untuk PDF. Unduh PDF dengan Bearer JWT tanpa token di URL. Lihat [aturan invoice v1](api-requirements.md#aturan-invoice-v1).

## Integrasi campaign dan pengaturan

- Gunakan [kontrak campaign, pengaturan dan audit](api-requirements.md#campaign-pengaturan-dan-audit-v1). Invoice dan simulasi HPP memilih satu campaign sesuai tanggal WIB. Jika hasil ambigu, jangan pilih otomatis. Form tetap terbuka saat backend menolak promo.
- Tema terang/gelap tersimpan di browser melalui invoa.theme. Jika penyimpanan browser dibatasi, tema berlaku selama sesi React. Tema tidak dikirim ke API.
- Simpan pengaturan usaha dan pajak melalui satu PATCH settings. Di mode API, kolom pemilik, kota, NPWP dan rekening yang belum memiliki kontrak tulis dinonaktifkan. Mode demo tetap terpisah.
- Audit dimuat saat membuka pengaturan. Pencarian teks, filter sumber dan unduhan CSV mengikuti halaman aktif. Filter action dan rentang tanggal tersedia pada API. Sumber system ditampilkan sebagai SYSTEM.
- Raka memeriksa relasi campaign_items, harga satuan, periode WIB dan nilai pajak tersimpan. Kia memeriksa akses pemilik, informasi yang dikembalikan audit, replay dan konflik bersamaan. Salma memeriksa status campaign pada HPP dan invoice serta pemuatan ulang pengaturan.

## Review impor di React

Gunakan [kontrak impor](api-requirements.md#impor-csv-dan-ocr-v1). Pada mode API, perubahan kolom, sel atau pilihan dampak saldo menonaktifkan tombol konfirmasi sampai server menghitung ulang preview. Tampilkan jumlah baris yang dilewati. Batalkan preview sebelum mengganti berkas.

Bon dikoreksi melalui draft OCR berversi. Pengguna harus mengonfirmasi versi yang ditinjau. Jangan mengirim hasil OCR melalui endpoint pembelian manual. Jika pembaca tidak tersedia, pengguna tetap dapat memasukkan pembelian secara terpisah. Menutup dialog tanpa pembatalan yang berhasil meninggalkan preview sampai kedaluwarsa.
