# INVOA Agent — Modul Rizkia (Keamanan, Tool Calling, CSV Mapper & Panel HITL)

Modul terisolasi dan siap integrasi untuk memenuhi tugas **Rizkia (`luminariadev`)** pada **Kartu #6 (`KANBAN-INVOA.md`)** serta **Issue #7 (`ratuqurratul33/readme_INVOA`)**.

## Cakupan terhadap Kanban

| Persyaratan Kanban / Issue #7 | Implementasi | Penerima Serah Terima |
|---|---|---|
| Kebijakan sesi, hak akses profil (`BR-01`), validasi input, rate limiter | `SECURITY_POLICY.md`, `rust/src/auth.rs`, `rust/src/guard.rs`, `rust/src/error.rs` | **Ratu** (integrasi middleware backend Rust) |
| Kontrak & validasi tool calling (10 tool, schema ketat `additionalProperties: false`) | `contracts/tools.json`, `rust/src/tools.rs`, `web/src/lib/tools.ts` | **Ratu**, **Raka** |
| Siklus draft, versi optimistik, `Idempotency-Key`, pemisahan HPP aktif vs simulasi | `rust/src/draft.rs`, `contracts/api-contract.md`, `contracts/mochi-hipud.seed.json` | **Ratu**, **Raka** |
| Pemetaan CSV berbantuan AI + fallback kamus lokal (5 dataset: `customer`, `material`, `recipe`, `invoice`, `expense`) | `web/src/lib/csvMapper.ts` | **Raka** |
| Panel persetujuan React/TypeScript (HITL: Simpan / Ubah / Batal, klarifikasi ambigu, loading, expired, error) | `web/src/components/ApprovalPanel.tsx`, `web/src/components/ApprovalPanel.css`, `web/src/lib/agentClient.ts` | **Raka** (pasang), **Salma** (review mobile 360px) |
| Guard input client-side & redaksi PII (UU PDP No. 27/2022) | `web/src/lib/guard.ts`, `web/src/lib/pii.ts` | **Raka**, **Ratu** |
| Pengujian otomatis & CI workflow | `tests/module.test.mjs`, `rust/src/*` (`#[cfg(test)]`), `.github/workflows/agent-security.yml` di root repo | Seluruh tim |

## Menjalankan Pengujian Lokal

```powershell
# Rust (unit test & lint)
cd rust
cargo test
cargo clippy --all-targets -- -D warnings

# TypeScript / Node tests
cd ../web
npx tsc --noEmit
node --test ../tests/module.test.mjs ../tests/csv.test.mjs
```

## Konvensi & Catatan Integrasi
- **Invoice CSV multi-item:** Kunci duplikat memakai `invoice:<Nomor>:<Item>` sehingga satu nomor invoice dengan beberapa item berbeda tidak ditandai duplikat, sedangkan baris `(Nomor, Item)` yang sama tetap terdeteksi duplikat.
- **Autentikasi:** `auth::Session` hanya berisi identitas Clerk terverifikasi. Backend membentuk `auth::ProfileScope` dari hasil `users.clerk_user_id = sub` sebelum mengakses data. Modul memakai Axum 0.8, sama dengan `backend/`.
- **Keputusan draft:** aktifkan fitur `postgres` lalu pakai `store::resolve_scope` dan `store::begin` (`rust/src/store.rs`, butuh migrasi 0003 dan 0004). Tulis baris bisnis lewat `OpenDraft::connection()`, kemudian panggil `approve`, `cancel` atau `revise`. Semuanya satu transaksi, dan draft yang tidak diselesaikan otomatis di-rollback. Uji dengan `TEST_DB` ke PostgreSQL sekali pakai: `cargo test --all-features -- --include-ignored`.
- **Dokumen spesifikasi:** `product-specs/KANBAN-INVOA.md` (terbaru) memakai studi kasus **Mochi Hipud** dengan **8 menu** (termasuk **Mitra**). Issue #7 masih menyebut *Kedai Kopi Senja* / 7 menu; modul ini mengikuti versi **Mochi Hipud**.
