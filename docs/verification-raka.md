# Verifikasi lokal setelah PR #36

Basis [PR #36](https://github.com/ratuqurratul33/invoa-agent/pull/36) pada 5101e4f. Pengujian gabungan memakai worktree sementara dengan [PR #35](https://github.com/ratuqurratul33/invoa-agent/pull/35) pada 459b245. Hasil integrasi perlu diuji ulang jika salah satu commit berubah.

| Issue | Bukti lokal | Yang masih perlu dikonfirmasi |
|---|---|---|
| #3 dan #6 | [Serah terima Salma dan Ratu](handoff-3-6.md). PostgreSQL 17 lulus 18 tes integrasi dan 8 tes data. Migrasi 0001–0006, verifikasi, dump dan restore ke database terpisah lulus. Kalkulator HPP lulus 14 tes Rust. | Penerimaan oleh tim dan validasi pada staging terpisah. |
| #12 | 29 tes OCR/CSV dengan seluruh fitur, termasuk 11 tes PostgreSQL. Pratinjau belum membukukan transaksi. Konfirmasi ulang invoice historis sesudah membuka kembali penyimpanan tidak menambah pembayaran atau saldo. | Adapter HTTP konfirmasi OCR dan uji API nyata. |
| #9 dan #33 | 16 tes frontend, 16 tes modul integrasi dan 6 tes agen. Kunci pembayaran bertahan saat respons hilang lalu percobaan ulang mendapat 503. Pembacaan daftar lengkap menolak jumlah data yang berubah saat berpindah halaman. | Salma menghubungkan kontrol halaman ke readInvoices. Pengujian login, transaksi dan akses lintas profil dengan penyedia sesi sebenarnya masih diperlukan. |
| #10 | Build demo dan pemeriksaan lokal lulus. Setelah build, jalankan `npm --prefix frontend run test:preview` untuk memeriksa halaman langsung, aset JS/CSS dan respons jalur konfigurasi. | CLI Vercel belum login dan branch Neon yang terlihat hanya production. [Langkah staging dan rilis](deployment-preview.md). |

## Hasil gabungan #35 dan #36

Merge sementara tanpa konflik. Backend Rust berhasil terhubung ke PostgreSQL lokal dengan migrasi lengkap. Pengujian HTTP menggunakan pasangan kunci uji sementara dan token sintetis. Enam respons memuat ID permintaan serta header CORS untuk origin terdaftar.

| Permintaan lokal | Respons | Arti |
|---|---|---|
| GET /health | 200 | Server hidup |
| GET /api/v1/session tanpa token | 401 AUTH_INVALID | Akses ditolak |
| GET /api/v1/session dengan token kedaluwarsa | 401 AUTH_INVALID | Pembeda AUTH_EXPIRED belum tersedia |
| GET /api/v1/session dengan token valid | 503 DATA_UNAVAILABLE | Pemetaan identitas ke profil masih tertunda |
| PATCH /api/v1/profile tanpa kunci, token valid | 400 VALIDATION_ERROR | Header wajib |
| PATCH /api/v1/profile dengan kunci dan token valid | 503 DATA_UNAVAILABLE | Belum membuktikan penyimpanan profil dan replay lewat HTTP |

## Regresi pengeluaran

Pada profil uji tanpa pengeluaran, buka Catat Pengeluaran Pertama. Pastikan nominal kosong. Tinjau bon sintetis 10 kg, koreksi menjadi 9 kg, lalu simpan. Periksa bahwa permintaan manual memuat 9.000 g, tanggal dan nomor bon. Buka form baru lewat kedua tombol. Pastikan bahan, pemasok dan akun kas kosong. Pengujian browser dengan HTTP simulasi lulus di lebar 360, 390 dan 1280 px. Di mode API, pesan saldo kurang memakai kode server INSUFFICIENT_CASH yang dinormalisasi menjadi INSUFFICIENT_BALANCE.

Tes impor PostgreSQL memakai skema terisolasi dengan migrasi sampai 0005. Fungsi stok 0006 menunjuk skema public secara eksplisit sehingga diuji pada database terpisah melalui stock.integration.mjs. Tidak ada seed atau reset production.

Preview demo lokal juga membuka sembilan rute aplikasi secara langsung pada ketiga lebar layar tanpa galat JavaScript atau luapan horizontal. Aset HTTPS eksternal diblokir saat pengujian lokal.
