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
