# INVOA Agent

Untuk build Vercel, gunakan [panduan preview](../docs/deployment-preview.md) dari root repositori.

## Menjalankan aplikasi

Gunakan Node.js 22.20 seperti CI. Jalankan dari root repositori. Build memerlukan akses ke `modules/frontend-integration/src`. Tes juga membaca contoh kontrak di `docs` dan `modules`.

```bash
cd frontend
npm ci
npm test
npm run build
npm run dev
```

Buka `/app/dashboard`. Salin `.env.example` ke `.env.local` jika perlu konfigurasi lokal, lalu jalankan ulang Vite.

- **Demo lokal** berjalan saat `VITE_API_BASE_URL` dan `VITE_CLERK_PUBLISHABLE_KEY` kosong. Gunakan data sintetis. Pengaturan menyediakan simulasi loading, kosong, dan gagal.
- **Mode API** membutuhkan kedua nilai. Gunakan origin seperti `http://localhost:8080` dan publishable key Clerk untuk development. Daftarkan origin Vite pada CORS backend. Jika hanya satu nilai terisi, ruang kerja menampilkan kesalahan konfigurasi. Kegagalan autentikasi atau pemuatan data tidak mengaktifkan demo.
- **Sebelum rilis**, pastikan kedua nilai sudah disetel saat build. Uji login, penolakan akses lintas profil, pembayaran dan pembaruan saldo di lingkungan uji. Tes otomatis memakai respons HTTP simulasi.

## Integrasi issue #9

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

## Halaman dan fitur demo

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
