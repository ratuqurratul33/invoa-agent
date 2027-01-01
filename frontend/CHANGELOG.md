# Changelog — INVOA Agent Frontend

Semua perubahan penting pada branch `feat/frontend-ui` dicatat di sini. Format mengikuti prinsip [Keep a Changelog](https://keepachangelog.com/id/1.0.0/) dan [Semantic Versioning](https://semver.org/).

## [v0.2.0-frontend-ui] — 2026-12-29

### Added
- Alur autentikasi nyata: `/register` (meter kekuatan sandi 6 kriteria), `/forgot-password` (4 langkah OTP), validasi sesi & isolasi ruang kerja per email di `localStorage`.
- Modal **Buat Mitra Baru 5 tab** dengan filter tipe, pencarian, dan validasi inline Bahasa Indonesia.
- Modal **Scan Kamera & OCR Bon** dengan dukungan kamera belakang langsung (`getUserMedia`) + unggah foto/PDF.
- Dukungan lampiran multi-format di **VOA AI Agent** (`CSV`, `Gambar`, `PDF`, `DOC/DOCX`, `Excel` maks. 10 MB).
- Pemisahan komponen **Desktop vs Mobile** (`components/shell/*` dan `components/dashboard/*`).
- Optimasi **route-level code splitting** (`React.lazy` + `Suspense`), memangkas bundle inti ~72% (`1.083 kB → 304 kB`).
- Laporan Pengujian Quality Assurance Putaran 1 (`docs/qa/laporan-pengujian-qa-invoa-agent.pdf`, 42 halaman).
- Logo aplikasi baru (`public/assets/invoa-app-logo.png`), ikon kepala VOA (`voa-head-icon.png`), dan maskot VOA *full-body* kompak (`96px`).

### Changed
- Perombakan `/app/settings` menjadi **4 tab horizontal full-width** (*Profil Saya*, *Usaha & Invoice*, *Keamanan & Sandi*, *Audit Log & Data*) tanpa *double sidebar* atau tab tema ganda.
- Penyeragaman design system (*border-radius* `12px` kartu / `8px` kontrol / `6px` badge, kontras Light/Dark WCAG AA, hapus *eyebrow* biru di `PageHeader`, `EmptyState` penuh tinggi layar).
- Tampilan mobile dirapikan: KPI grid `2×2`, *hamburger drawer* menggantikan bottom nav bertumpuk, filter 1 baris geser horizontal, tombol aksi tunggal rata kanan, dan penyembunyian 3 kartu ringkasan HPP khusus mobile.
- Header Dashboard dibersihkan; toggle sembunyikan saldo dipindah ke kartu **Total Saldo Kas**.

### Fixed
- **`QA-01` (`InvoicesPage.tsx`):** sinkronisasi otomatis `customerId` & `payAccountId` ke data aktif pertama.
- **`QA-02` (`ExpensesPage.tsx`, `CampaignsPage.tsx`):** hapus *hardcoded ID*, sinkron otomatis ke item pertama tersedia.
- **`QA-05` (`VoaAgentDrawer.tsx`):** perbaikan siklus React 19 `StrictMode` pada `panel.dispose()` sehingga `ApprovalPanel` tampil normal + *auto-scroll*.
- **`QA-06` (`IntroPage.tsx`):** perbaikan trigger GSAP ScrollTrigger (`rootRef.current`), menghilangkan warning `#beranda`.
- **`QA-08` (`PartnersPage.tsx`):** ganti tooltip wajib isi bawaan Inggris menjadi pesan error inline Bahasa Indonesia.
- **`QA-09` (`AppShell.tsx`, `Primitives.tsx`):** perkecil maskot VOA *full-body* ke `96px` dan kunci scroll latar saat `Modal` terbuka.
- **CSS `index.css`:** bungkus `.invoa-input` / `.invoa-btn` / `.invoa-card` ke `@layer components` agar utilitas `pl-11` tidak tertimpa dan ikon pencarian bebas bentrok teks.
- **`MenuHppPage.tsx`:** perbaiki layar putih kosong pada akun baru tanpa menu.

## [v0.1.0-frontend-ui] — Sebelumnya
- Inisialisasi halaman publik Three.js + GSAP, 8 menu inti UI, integrasi snapshot PR #17–#21, dan folder aset maskot VOA 3D.
