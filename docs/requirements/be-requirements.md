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

