# INVOA Agent — Frontend (`feat/frontend-ui`)

[![React](https://img.shields.io/badge/React-19-2B46F5?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6.2-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Version](https://img.shields.io/badge/version-v0.2.0--frontend--ui-16A34A)](./CHANGELOG.md)

Untuk build Vercel, gunakan [panduan preview](../docs/deployment-preview.md) dari root repositori.

Antarmuka web responsif (Desktop & Mobile) untuk **INVOA Agent** (*Invoice Automation & Human-in-the-Loop AI Agent* bagi UMKM Indonesia), dikembangkan oleh **Salma Nur Oktavia** pada branch `feat/frontend-ui`.

> Branch ini **hanya memodifikasi folder `frontend/`** sehingga aman terhadap `main`, backend Rust, serta branch rekan tim lainnya.

## Fitur Utama

- **Halaman Publik (`/`)**: Landing page interaktif berbasis Three.js shader & animasi GSAP ScrollTrigger tanpa tombol/FAQ akun demo.
- **Autentikasi Mandiri (`/login`, `/register`, `/forgot-password`)**: Registrasi akun nyata dengan **meter kekuatan kata sandi 6 kriteria**, alur lupa kata sandi 4 tahap (Email → OTP 6 digit → Sandi Baru → Berhasil), serta isolasi ruang kerja per email di `localStorage` (`invoa_accounts_v1`, `invoa_workspace_v1_<email>`).
- **Dashboard (`/app/dashboard`)**: 4 kartu KPI (grid `2×2` di mobile), tombol sembunyikan/tampilkan saldo langsung di kartu **Total Saldo Kas**, grafik **Arus Kas 7 Hari**, grafik donat **Status Invoice**, alert perhatian, dan mutasi terbaru.
- **Invoice & Kwitansi (`/app/invoices`)**: Filter status 1 baris, empty state full-height, buat invoice manual dengan **+ Tambah Mitra inline**, sinkronisasi pelanggan otomatis, 1 diskon efektif per item, pajak opsional setelah diskon, pembayaran penuh lunas, serta pratinjau PDF Invoice/Kwitansi.
- **Mitra (`/app/partners`)**: Pencarian rapi + filter tipe (`Semua | Pelanggan | Pemasok | Pelanggan & Pemasok`), modal **Buat Mitra Baru 5 tab** dengan validasi inline Bahasa Indonesia.
- **Menu & HPP (`/app/menus`)**: Perbandingan **HPP Aktif**, **Simulasi Harga Beli Baru**, dan **Dampak Campaign**, kalkulator target food cost (pembulatan Rp500), modal tambah menu, dan impor CSV resep.
- **Bahan & Stok (`/app/stock`)**: Satuan dasar (`g`, `ml`, `pcs`), peringatan stok menipis & perubahan harga beli, mutasi stok, serta riwayat harga beli.
- **Pengeluaran & Kamera OCR (`/app/expenses`)**: Form pembelian/operasional dinamis, **Scan Kamera Langsung (`getUserMedia`)** + unggah foto/PDF dengan draf koreksi dampak kas & stok sebelum disimpan, serta impor CSV.
- **Kas & Laporan (`/app/cash`)**: Ringkasan saldo tiap akun kas, filter akun, buku mutasi, dan ekspor arsip CSV.
- **Campaign & Diskon (`/app/campaigns`)**: Manajemen promo diskon per menu dengan aturan 1 diskon efektif per item.
- **Pengaturan & Audit (`/app/settings`)**: Navigasi **4 tab horizontal full-width** (*Profil Saya*, *Usaha & Invoice*, *Keamanan & Sandi* + meter kekuatan, *Audit Log Read-Only* dengan pencarian/filter/ekspor CSV & Zona Berbahaya terpisah).
- **VOA AI Agent (`VoaAgentDrawer`)**: Maskot VOA 3D kompak (`96px` desktop, tombol kepala mobile), sapaan terpersonalisasi, **lampiran multi-format** (`CSV`, `Gambar`, `PDF`, `DOC/DOCX`, `Excel` maks. 10 MB), serta `ApprovalPanel` human-in-the-loop.

## Arsitektur Kode (Pemisahan Desktop & Mobile)

```text
frontend/
├── docs/qa/
│   └── laporan-pengujian-qa-invoa-agent.pdf   # Laporan QA Putaran 1 (PDF, 42 hal.)
├── public/assets/
│   ├── invoa-app-logo.png                     # Logo aplikasi & favicon
│   └── voa-mascot/                            # Aset 3D transparan maskot VOA
├── src/
│   ├── components/
│   │   ├── auth/                              # AuthSplitLayout, PasswordStrengthMeter
│   │   ├── dashboard/                         # DashboardDesktopActions, DashboardMobileGrid
│   │   ├── shell/                             # DesktopSidebar, MobileHeaderDrawer,
│   │   │                                      # VoaCompanionDesktop, VoaButtonMobile, navConfig
│   │   ├── ui/                                # Primitives (PageHeader, FilterPills, EmptyState, Modal, StatCard)
│   │   ├── CsvImportModal.tsx
│   │   ├── HeroThreeBackdrop.tsx
│   │   └── VoaAgentDrawer.tsx
│   ├── integrations/                          # Snapshot read-only modul tim (PR #17–#21)
│   ├── layouts/AppShell.tsx                   # Komposisi shell desktop & mobile
│   ├── pages/                                 # 13 halaman dengan React.lazy code splitting
│   ├── data/demoStore.tsx                     # Store lokal terisolasi per akun
│   ├── styles/index.css                       # Token tema Light/Dark & @layer components
│   ├── types/domain.ts
│   └── utils/format.ts
├── CHANGELOG.md
└── README.md
```

## Modul Integrasi Tim (Snapshot Read-Only)

| Sumber | Branch | Status di UI |
|---|---|---|
| **Rizkia (PR #17)** | `feat/agent-security-panel` | Terhubung (`ApprovalPanel`, `guard.ts`, `pii.ts`, `csvMapper.ts`) |
| **Raka (PR #18 & #20)** | `feat/db-seed-neon`, `feat/ocr-csv-importer` | Terhubung (fixture CSV & contoh bon OCR) |
| **Raka (PR #21)** | `feat/api-frontend-integration` | `panel.ts` terhubung (`mockClient`); `api.ts` & `data.ts` siap disambung ke backend live |

## Performa Build (Code Splitting)

Seluruh route dimuat dengan `React.lazy` + `Suspense`:
- **Bundle JS inti:** `304,01 kB` (gzip `95,52 kB`), turun ~72% dari `1.083,04 kB`.
- **Halaman aplikasi:** `3,95 kB` – `20,27 kB` per route.
- **Three.js / GSAP:** terisolasi di halaman publik `IntroPage`.

## Menjalankan Secara Lokal

```bash
cd frontend
npm install
npm run typecheck
npm run build
npm run dev
```

## Laporan Quality Assurance

- **PDF Laporan QA Putaran 1:** [`docs/qa/laporan-pengujian-qa-invoa-agent.pdf`](./docs/qa/laporan-pengujian-qa-invoa-agent.pdf)
- **PDF Laporan QA Putaran 2 (Terbaru, Diagram Hitam-Putih):** [`docs/qa/laporan-pengujian-qa-part-2-invoa-agent.pdf`](./docs/qa/laporan-pengujian-qa-part-2-invoa-agent.pdf)
- Putaran 2 memverifikasi peningkatan kelulusan dari **21/30 (70,0%) → 26/30 (86,7%)**, dengan **0 console SEVERE error** dan **0 GSAP warning** (`QA-01`, `QA-02`, `QA-05`, `QA-06`, `QA-08`, `QA-09` berstatus **Fixed/Pass**).

## Catatan Serah Terima Backend

`src/data/Workspace.tsx` menyediakan sesi Clerk dan aksi halaman. Klien bersama di `modules/frontend-integration/src` menangani token, batas waktu dan galat. Lihat [matriks endpoint](../docs/requirements/endpoint-matrix.md) dan [contoh API](../docs/requirements/api-requirements.md).

- `snapshot.ts` memeriksa kecocokan `session.profile_id` dan `profile.id` sebelum membaca data usaha. Backend tetap harus memeriksa akses setiap permintaan. `snapshot.ts` menerima `partners.role` (`customer`, `supplier`, `both`) dengan deduplikasi ID lintas kueri `?role=customer` dan `?role=supplier`, dan `modules/frontend-integration/src/api.ts` memetakan seluruh 15 kode error minimum dari `docs/requirements/api-requirements.md`. Adapter mengasumsikan `{success:true,data:...}`, daftar lengkap berupa array atau `data.items`, dan nama field snake_case. Skema Zod mencatat asumsi untuk respons yang belum memiliki contoh. Satu respons wajib yang tidak valid menghentikan pemuatan ruang kerja.
- Untuk invoice, frontend juga menerima `data.items` bersama `data.page` dan `data.total_pages` mulai dari 1. Ini asumsi sementara sampai tim API menetapkan format. Halaman berikutnya diminta lewat `?page=2` dan seterusnya. Batas 100 halaman API mencegah pengambilan tanpa batas. Nomor halaman keliru, ID ganda atau total halaman berubah akan menghentikan pemuatan. UI memfilter seluruh hasil sebelum membaginya per 10 invoice.
- `backend.ts` menahan klik ganda. Setelah respons hilang, permintaan berbeda untuk metode dan rute yang sama ditahan hingga permintaan awal terselesaikan. Rute lain dan batch CSV lain tetap dapat diproses. Bila respons transaksi hilang, cek status di server sebelum mencoba lagi. Permintaan yang sama memakai ulang kunci dan waktu asli selama koneksi halaman masih aktif. Muat ulang tab menghapus riwayat percobaan. Server harus menerapkan idempotensi.
- `hpp.ts` mengharapkan laporan HPP Rust pada `data` detail menu. `imports.ts` mengirim ID batch dan versi setelah konfirmasi CSV. Hasil OCR perlu diperiksa dan dilengkapi melalui pembelian manual.
- Mode API mendukung pembuatan draf invoice, pembayaran penuh dan pembatalan. Unduhan kwitansi membutuhkan `receipt_id`. Penerbitan invoice, tunai langsung, konfirmasi khusus OCR, mutasi stok dan riwayat harga belum terhubung. Cocokkan semua skema dengan backend saat endpoint tersedia.

## Sumber komponen dan data demo

| Sumber | Branch & Commit | File yang Dipakai |
|---|---|---|
| **Rizkia (PR #17)** | `feat/agent-security-panel` @ `6fbff5d` | `ApprovalPanel.tsx/.css`, `types.ts`, `csvMapper.ts`, `guard.ts` (termasuk tolak BiDi pre-normalize), `pii.ts`, `tools.ts`, `mochi-hipud.seed.json`, `tools.json` (panggilan API agen memakai `src/data/agent.ts` lewat `modules/frontend-integration/src/api.ts`) |
| **Raka (PR #18)** | `feat/db-seed-neon` @ `98a1b3b` | `comparison-dataset.json`, 5 fixture CSV (`public/fixtures/csv/*.csv`), `bon-gula-10kg.svg`, `bon-gula-10kg.expected.json` |
| **Raka (PR #20)** | `feat/ocr-csv-importer` @ `a3eb8ef` | `ocr-csv-contract.json` (aturan `BR-15` & `impact.cash_by_account`) |
