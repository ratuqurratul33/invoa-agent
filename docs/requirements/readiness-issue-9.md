# Audit integrasi tujuh menu

Acuan audit adalah main `622785c`, [issue #9](https://github.com/ratuqurratul33/invoa-agent/issues/9) dan [panduan integrasi](react-api-integration.md). Pengujian lokal memakai respons HTTP simulasi. Bukti transaksi lintas layanan masih diperlukan.

## Temuan untuk uji penerimaan

| Prioritas | Lokasi dan kondisi | Dampak dan langkah verifikasi |
|---|---|---|
| P0 | `backend/src/main.rs` hanya memasang /health | Mode API memerlukan sesi, profil dan semua daftar di `frontend/src/data/snapshot.ts`. Uji login Clerk dan buka tujuh menu di staging setelah endpoint tersedia. Satu respons wajib yang gagal menghentikan pemuatan ruang kerja. |
| P1 | `frontend/src/data/backend.ts`, fungsi write | Putus koneksi setelah mengirim pembelian lalu kirim pembayaran lain. Klien menolak aksi berbeda dengan DUPLICATE_REQUEST selama hasil pertama belum pasti. Perlu mekanisme rekonsiliasi status transaksi sebelum membuka blokir. Pertahankan kunci asli saat mencoba lagi. |
| P1 | `frontend/src/data/snapshot.ts` dan `pages/InvoicesPage.tsx` | Berikan dua halaman dengan invoice lunas hanya pada halaman kedua. Filter lokal hanya mencari di halaman pertama. Sepakati metadata paginasi API dan uji perpindahan halaman dengan filter aktif. |
| P1 | `frontend/src/pages/ExpensesPage.tsx` dan [matriks endpoint](endpoint-matrix.md) | Rute pemindaian tersedia di kontrak. Rute revisi dan konfirmasi draf OCR belum ditentukan. Form menyimpan pembelian manual. Sebelum mengaktifkan konfirmasi OCR, uji versi kedaluwarsa, isolasi profil dan pengiriman ulang sesuai kontrak Rust. |
| P2 | `frontend/src/data/Workspace.tsx` dan `modules/frontend-integration/src/api.ts` | Simulasikan INSUFFICIENT_CASH saat mengirim Rp100.000 dengan saldo Rp20.000. Pesan umum belum menunjukkan nominal yang diperlukan. |

Keempat temuan setelah P0 berasal dari penelusuran kode. Untuk menyelesaikan #9, uji juga dampak pembelian ke stok, simulasi HPP tanpa mengubah harga aktif, pembayaran penuh, PDF, campaign, pajak, panel VOA dan pembaruan setelah refresh dengan API sebenarnya.

## Tindak lanjut frontend setelah audit

- P1 transaksi. Respons pembelian yang hilang tidak lagi memblokir pembayaran invoice lain. Tes memastikan percobaan ulang pembelian mempertahankan isi dan kunci. Perubahan isi pada operasi yang sama masih ditahan sebagai perlindungan. Rekonsiliasi otomatis memerlukan status transaksi dari server.
- P1 invoice. UI memuat seluruh halaman sesuai [asumsi paginasi](../../frontend/README.md), menerapkan filter lalu menampilkan sepuluh baris per halaman. Format metadata masih perlu dikonfirmasi.
- P2 saldo. Form pembelian dan pengeluaran menampilkan nominal yang dibutuhkan, saldo terakhir dan selisih bila saldo terakhir kurang. Nilai terakhir mungkin berubah sebelum transaksi diproses.
- Uji browser dengan HTTP simulasi pada 360, 390 dan 1280 px menemukan invoice lunas di halaman kedua dan menampilkan selisih Rp80.000 untuk pengeluaran Rp100.000 dengan saldo terakhir Rp20.000.
- P1 konfirmasi OCR tetap menunggu kontrak API. Belum ada perubahan backend.

## Bukti lokal pada branch tindak lanjut

- #12 memeriksa profile_id pratinjau CSV dan OCR. Bon sintetis mengisi formulir manual dengan pemasok, bahan, jumlah, tanggal, nomor dan akun kas. Pilihan yang tidak cocok perlu dilengkapi pengguna. Di browser 360, 390 dan 1280 px, koreksi 10 kg menjadi 9 kg mengirim 9.000 g setelah pengguna menyimpan. Pengujian memakai hasil OCR simulasi.
- Tes Rust dengan PostgreSQL mencakup lima dataset, pengulangan konfirmasi dan invoice historis. Jalankan `cargo test --locked --all-features -- --include-ignored` di `modules/ocr-csv` dengan TEST_DB lokal khusus tes.
- #3 memakai PostgreSQL 17 lokal. Migrasi 0001 dan 0002, seed Mochi Hipud, reset terisolasi serta pemulihan pg_dump ke database terpisah lulus. Jalankan [prosedur database demo](../../modules/data-hpp/README.md) pada staging terverifikasi sebelum rilis. Konfirmasi dengan tim bahwa Mochi Hipud menggantikan Kedai Kopi Senja pada kriteria #3.
