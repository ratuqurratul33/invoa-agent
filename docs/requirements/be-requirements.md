# Backend Requirements

## Setup awal

Backend menggunakan Rust dengan entry point `backend/src/main.rs`. Dependency dan metadata berada di `backend/Cargo.toml`. Modul awal meliputi `config`, `database`, `errors`, `handlers`, `middleware`, `models`, `routes`, `schemas`, dan `services`.

## Kontrak arsitektur

```text
React + Vite → Rust + Axum → Neon PostgreSQL
```

API bisnis menggunakan `/api/v1`. Route Agent yang sudah ditetapkan Rizkia menjadi pengecualian resmi di `/api/agent/drafts`.

Clerk mengelola login, session, logout, dan refresh token. Backend memverifikasi Clerk-compatible JWT RS256, profile, permission, dan menjalankan business logic.

## Domain customer dan supplier

Database memakai tabel `partners` dengan role `customer`, `supplier`, atau `both`. Mitra di UI berarti customer/pelanggan, sedangkan Supplier berarti tempat atau organisasi sumber pembelian/pengeluaran.

Server dasar berjalan pada port dari `SERVER_PORT`, default `8080`. Endpoint awal `GET /health` mengembalikan status service. `DATABASE_URL` sudah disiapkan sebagai placeholder koneksi database dan implementasi pool/migration dikerjakan pada branch backend.

## Cara menjalankan

```bash
cd backend
copy .env.example .env
cargo run
```

Health check: `http://localhost:8080/health`

## Ketentuan API

- Backend bertanggung jawab atas business logic, validasi, authentication, authorization, dan akses database.
- Response API harus konsisten dan tidak membocorkan data sensitif.
- Kontrak endpoint baru harus didokumentasikan sebelum frontend mengintegrasikannya.
- Backend mengikuti endpoint matrix v1 dan tidak menambah endpoint baru tanpa keputusan PM.

## Target implementasi v1

Selaraskan Axum 0.7 di backend ke 0.8 pada branch implementasi agar kompatibel dengan modul keamanan Kia. Uji router dan middleware setelah upgrade. Ikuti [kontrak API](api-requirements.md) untuk aksi invoice, validasi pagination dan replay.

Bagikan helper penerbitan serta pembayaran dengan cash-sale. Teruskan transaksi DB yang sama ke kedua helper, commit hanya di service terluar. Kunci status invoice dan stok terkait sebelum transisi agar dua key berbeda pun tidak menggandakan mutasi. Gunakan enum Serde bertag `approval_type` dengan field khusus per varian dan tolak field silang.

## Invoice dan kwitansi v1

Gunakan transaksi dan replay bersama. Serialisasi penomoran per profil, kunci invoice sebelum transisi, lalu panggil apply_invoice_stock dari migration 0006. Generate PDF di Rust setelah pemeriksaan profil. Uji dua pembayaran bersamaan dan rollback langsung lunas. Lihat [aturan invoice v1](api-requirements.md#aturan-invoice-v1).

## Urutan implementasi backend setelah kas

1. `feat/backend-dashboard-reports` mencakup dashboard, notifikasi dinamis, laporan arus kas, ekspor, dan pembayaran tagihan historis tanpa pemanggilan apply_invoice_stock.
2. `feat/backend-campaigns-settings` melengkapi campaign, pengaturan pajak dan pembacaan audit untuk workspace React.
3. `feat/backend-imports-integration` menyambungkan impor dan OCR.
4. `feat/backend-agent-integration` menyambungkan alur persetujuan Agent sebelum uji gabungan.

Raka memeriksa rekonsiliasi saldo awal, mutasi, penerimaan historis dan periode WIB. Kia memeriksa isolasi profil termasuk unduhan, replay, dan perlindungan CSV. Salma memeriksa kesamaan angka tampilan dan ekspor. Lihat [kontrak dashboard dan laporan](api-requirements.md#dashboard-dan-laporan-arus-kas-v1).

## Integrasi impor dan bon

Kode HTTP berada di [backend/src/imports](../../backend/src/imports/mod.rs). Parser, perhitungan berskala, pemeriksaan duplikat dan penyimpanan berasal dari [modul OCR/CSV](../../modules/ocr-csv/README.md).

- Worker blocking dibatasi tiga per proses. Tiap permintaan membuka koneksi PostgreSQL melalui DATABASE_URL. Di luar loopback server mewajibkan TLS menggunakan trust store sistem. Anggarkan koneksi ini di luar pool SQLx. Batas multipart khusus unggahan menyisakan 16 KiB untuk metadata. JSON mengikuti batas umum 256 KiB.
- Dalam satu transaksi, cek ulang pemilik dan sub Clerk, kunci profil, klaim key, baca preview sesuai profil dan versi, lalu jalankan sink Raka dalam savepoint. Saat konfirmasi server mengganti baris sementara dengan hasil akhir pada ID sama. Jika ada kegagalan, rollback juga mengembalikan preview. Retry konfirmasi sukses mengembalikan hasil tersimpan.
- Tanpa migration baru, preview CSV memakai envelope owner, cash dan value di import_batches.column_mapping_json, dengan fingerprint sementara berawalan preview:. Ketika disetujui, mapping, fingerprint asli dan import_rows mengikuti adapter Raka. OCR memakai ocr_drafts.corrected_payload_json. Data sementara mencakup isi sel dan ekstraksi sampai dibatalkan atau dibersihkan. Berkas biner tidak disimpan. Respons API tidak membawa raw_rows, row_overrides atau raw_extraction.
- Server menolak preview melewati 24 jam. Saat startup dan setiap jam proses pembersihan mengosongkan payload sementara kedaluwarsa. Audit dan hasil final tetap dipertahankan. Migration 0008 dari Raka menyediakan purchases.receipt_number untuk pembelian manual dan konfirmasi OCR. Untuk bon OCR lama dengan kolom ini kosong, backend juga memeriksa purchases.notes. Lihat [kontrak API](api-requirements.md) dan [laporan pengujian](../testing/backend-integration-report.md).
- Adapter ReceiptExtractor dan ColumnMappingSuggester belum terhubung ke layanan eksternal. Pemetaan lokal berjalan dahulu. Saat mapper dipasang hanya header kanonik atau column_N tanpa contoh baris boleh keluar. Usulan diterima bila menambah cakupan tanpa mengurangi jumlah baris valid. Tinjau timeout provider sebelum menghubungkan jaringan karena pemrosesan memakai kunci profil.
- Raka meninjau staging, replay, label sumber mutasi, bon dan migrasi lanjutan. Kia meninjau akses lintas profil, proteksi unggahan dan kontrak suggest_csv_mapping. Salma meninjau koreksi, preview dampak, pembatalan dan jalur manual.
