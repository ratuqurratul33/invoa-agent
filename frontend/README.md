# INVOA Agent — Frontend (`feat/frontend-ui`)

Implementasi UI/UX responsif **8 menu + halaman pengenalan publik + login + panel persetujuan VOA + OCR & CSV 5 dataset** oleh **Salma** (Issue `#4` / Kartu `3`).

Branch ini **hanya menyentuh folder `frontend/`** dan tidak mengubah `main`, `backend/`, `modules/`, `docs/`, atau `product-specs/`.

## Kode & Kontrak Tim yang Diambil (Read-Only Snapshot)

Disalin ke `src/integrations/` dan `public/fixtures/` tanpa mengubah branch pemiliknya:

| Sumber | Branch & Commit | File yang Dipakai |
|---|---|---|
| **Rizkia (PR #17)** | `feat/agent-security-panel` @ `6fbff5d` | `ApprovalPanel.tsx/.css`, `types.ts`, `agentClient.ts`, `csvMapper.ts`, `guard.ts`, `pii.ts`, `tools.ts`, `mochi-hipud.seed.json`, `tools.json` |
| **Raka (PR #18)** | `feat/db-seed-neon` @ `98a1b3b` | `comparison-dataset.json`, 5 fixture CSV (`public/fixtures/csv/*.csv`), `bon-gula-10kg.svg`, `bon-gula-10kg.expected.json` |
| **Raka (PR #20)** | `feat/ocr-csv-importer` @ `a3eb8ef` | `ocr-csv-contract.json` (aturan `BR-15` & `impact.cash_by_account`) |
| **Raka (PR #21)** | `feat/api-frontend-integration` @ `8798915` | `api.ts`, `data.ts`, `panel.ts` |

## Halaman & Komponen Utama

- `/` (`IntroPage.tsx`): Halaman pengenalan publik (tanpa splash screen) + tombol **Buka Preview Demo Tanpa Login** untuk QR poster.
- `/login` (`LoginPage.tsx`): Form masuk dengan penanganan `AUTH_INVALID` & pintasan akun demo.
- `/app/dashboard` (`M04`): Saldo kas (mask/unmask), pemasukan diterima (tanpa invoice belum bayar), pengeluaran, invoice belum dibayar, alert harga bahan & stok menipis, mutasi terbaru.
- `/app/invoices` (`M07–M09`): Daftar & filter status, draft manual + tombol **+ Tambah Mitra** inline tanpa kehilangan item draft, 1 diskon efektif per item, pajak opsional setelah diskon, Terbitkan / Bayar Penuh / Tunai 1× / Batalkan / Pratinjau PDF Invoice & Kwitansi, impor `invoices.csv` (`BR-15`).
- `/app/partners` (`M10`, Menu `#8`): Pelanggan & pemasok terpadu (tambah, edit, nonaktifkan tanpa hard delete, impor `customers.csv`).
- `/app/menus` (`M11–M12`): Kartu terpisah **HPP Aktif (`Rp6.300 / 31,5%`)**, **Simulasi Harga Beli Baru (`Rp6.550 / 32,75%`)**, **Dampak Campaign**, kalkulator target food cost (pembulatan ke atas Rp500), persetujuan terpisah harga dasar HPP, impor `recipes.csv`.
- `/app/stock` (`M13`): Daftar bahan & kemasan dalam satuan dasar, alert harga berubah, mutasi stok, riwayat harga beli, impor `materials.csv`.
- `/app/expenses` (`M14–M15`): Form pengeluaran/pembelian manual, **Scan OCR Bon (`bon-gula-10kg.svg`)** dengan koreksi & pratinjau dampak, impor `expenses.csv` dengan `impact.cash_by_account`.
- `/app/cash` (`M17`): Saldo per akun (`Kas Utama`, `Bank Demo`), buku mutasi kas, filter akun, ekspor laporan CSV.
- `/app/campaigns` (`M18`): Daftar campaign, periode aktif, target menu, aturan 1 diskon efektif per item (`BR-12`).
- `/app/settings` (`M19`): Profil, pajak opsional, tema Dark/Light, switcher state (`normal`/`loading`/`empty`/`error`), reset data demo, audit log read-only.
- **Panel VOA persisten (`VoaAgentDrawer.tsx`)**: Merender `ApprovalPanel` (PR #17) lewat `createPanel()` (PR #21) dengan guard input + redaksi PII.

## Menjalankan Lokal

```bash
cd frontend
npm install
npm run typecheck
npm run build
npm run dev
```

## Serah Terima ke Raka (Issue #9) & Ratu

- Ganti adapter mock di `src/data/demoStore.tsx` dan `mockClient` di `src/components/VoaAgentDrawer.tsx` dengan `createApi()`, `createDataStore()`, dan `createAgentClient()` memakai `import.meta.env.VITE_API_BASE_URL`.
- Tombol `normal | loading | empty | error` pada top bar dan halaman `/app/settings` tersedia untuk memudahkan review 4 state wajib.
