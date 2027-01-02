# Invoice dan pembayaran INVOA v1

Panduan integrasi untuk Ratu (BE), Raka (data), Rizkia (keamanan dan Agent) dan Salma (FE). Kontrak produk ada di [aturan invoice](../../../docs/requirements/api-requirements.md#aturan-invoice-v1) dan [matrix](../../../docs/requirements/endpoint-matrix.md). Status dan keputusan di bawah berlaku untuk branch lokal feat/backend-invoices-payments. Periksa commit sebelum menyimpulkan fitur sudah tersedia di main.

## Dependensi dan integrasi

- #41 membawa migration 0007. Jalankan bersama 0001–0006 di PostgreSQL uji. Jangan melakukan migration staging sebagai bagian tes lokal.
- #40 menyediakan profil Clerk, isolasi per usaha, validasi input, dan replay. #43 menambahkan versi harga menu, stok dan resep. Branch ini berangkat dari gabungan lokal 78dd1c0. Jangan mengambil #43 versi 13b202d saja sebagai dasar invoice.
- #42 adalah pekerjaan Agent terpisah. Endpoint invoice di sini untuk input manual. Persetujuan Agent harus diperiksa di server sebelum memanggil service transaksi. Jangan meneruskan source_channel, total, stok atau profile_id dari model.
- Daftar route ada di [master_data/mod.rs](../master_data/mod.rs). [write.rs](../master_data/write.rs) memakai satu transaksi untuk otorisasi ulang, claim, operasi, audit dan complete. [transaction.rs](../transaction.rs) memuat tipe hasil dan error bersama.

## Alur yang perlu diuji

| Aksi | Prasyarat dan dampak |
|---|---|
| Simpan draft | Pelanggan aktif customer/both, satu menu aktif, harga dan versi valid. Simpan nomor serta snapshot item tanpa mengubah kas atau stok. |
| Terbit langsung | Buat draft internal dan jalankan issue dalam transaksi yang sama. |
| Terbitkan draft | [draft.sql](draft.sql) mengecek harga, versi, pelanggan, tanggal dan campaign. Versi dibaca dari audit penciptaan. Draft lama tanpa audit tersebut perlu ditinjau sebelum migrasi. |
| Penyerahan | unpaid atau paid. Waktu server mengunci pembatalan. Penyerahan tidak melunasi invoice. |
| Bayar | Hanya unpaid, tunai ke cash, transfer ke bank, e-wallet ke ewallet. Nominal berasal dari total tersimpan. Satu payment, satu mutasi masuk dan satu kwitansi. |
| Langsung lunas | Issue dan pay dalam transaksi yang sama. Uji kegagalan saat akun salah sesudah pengurangan stok. Semua perubahan harus rollback. |
| Batal | Draft tanpa mutasi. Unpaid sebelum penyerahan memulihkan pemakaian dari stok historis melalui migration 0006. Paid dan transaksi historis ditolak. |
| Baca | [read.sql](read.sql) menggabungkan pelanggan, invoice, baris, payment dan receipt. Filter sebelum paginasi, urut created_at lalu ID. |

## Raka — data

1. [input.rs](input.rs) memakai rupiah integer. Contoh dua unit Rp4.000 dengan diskon manual Rp500 per unit menghasilkan dasar Rp7.000, pajak 11% Rp770, total Rp7.770. Diskon campaign diverifikasi ke campaign_items. Periksa pembulatan setengah rupiah dan total positif.
2. [usage.sql](usage.sql) menjumlahkan qty × portions_per_menu × qty_base / batch_portions per bahan, lalu membulatkan ke tiga desimal. [service.rs](service.rs) memanggil apply_invoice_stock pada transaksi yang sama. Jangan menulis ulang stok saat payment.
3. Penomoran memakai prefix profil, bulan bisnis Jakarta dan urutan minimal empat digit. Lock profil di handler menserialisasi permintaan. Writer impor lain perlu memakai disiplin lock yang sama dan menghormati unique index. Tidak ada tabel counter baru.
4. Tinjau retensi versi harga draft jika audit diarsipkan. Nama menu dan nominal disimpan pada invoice_lines. Informasi usaha dan pelanggan dibaca dari master data terbaru. Jika identitas pada dokumen lama wajib identik setelah perubahan, siapkan keputusan snapshot dan migration terpisah.
5. Nomor kwitansi penjualan di receipts berbeda dari nomor bon pembelian di purchases.receipt_number (migration 0008 dari #44).

## Rizkia — keamanan

- Verifikasi Clerk RS256 dan scope dari server. Tidak ada kredensial di request body. Uji 403 ketika akses profil dicabut dan 404 ketika ID dokumen berada di luar scope, termasuk endpoint PDF.
- Kunci per profil dan invoice sebelum mutasi. Uji ulang key sama dan payload sama, key sama payload berbeda, dua key berbeda membayar invoice sama, serta pembatalan berlomba dengan pembayaran. Jangan memanggil commit di tengah helper.
- PDF dihasilkan on demand menggunakan data profil aktif. Gunakan Bearer di header, cache private/no-store, tanpa token di URL. Nama unduhan dibatasi karakter aman. Jangan mencatat isi dokumen atau JWT.
- Transaksi penjualan manual berbeda dari draft pembelian Agent. Untuk #42 sinkronkan record_purchase dan sumber ai, cek timeout total Worker serta duplikasi job PostgreSQL saat mengintegrasikan workflow.

## Salma — React

Workspace memisahkan draft, terbit dan langsung lunas, mengirim price_version dan pilihan diskon, serta memakai idempotency key yang sama ketika retry. Invoice yang sudah diserahkan tidak menawarkan pembatalan. Mode API mengunduh PDF server, demo lokal tetap memakai cetak browser. Data receipt berasal dari respons invoice dibayar. Jangan mengarang ID kwitansi.

loadSnapshot juga bergantung pada dashboard, campaign, pengeluaran, pajak, mutasi kas dan audit. Tes integrasi per rute tidak membuktikan workspace penuh sudah dapat dibuka dengan backend saja.

## Verifikasi lokal

Dari backend, arahkan TEST_DB ke PostgreSQL lokal khusus uji dengan hak membuat database sementara. Gunakan data sintetis saja.

~~~powershell
cargo check --locked
cargo test --locked -- --include-ignored
cargo clippy --locked --all-targets -- -D warnings
cargo build --locked --release
~~~

[Integration test](integration.rs) dipanggil oleh authenticated_writes_and_replay setelah fixture inventory. [PDF](pdf.rs) memiliki pengujian sintetis. Untuk menyimpan contoh, arahkan INVOA_SAMPLE_DIR ke folder kosong yang sudah ada lalu jalankan cargo test --locked synthetic_documents. Desain A4 putih menampilkan informasi usaha, penerima, harga, diskon, subtotal, pajak dan status. Nama file contoh INV_SAL_INV_2026_0053_Sabtu 12 Des.pdf. Font bawaan saat ini terbatas ke ASCII. Logo pelanggan dan deskripsi khusus produk tidak disalin.

Dari frontend, jalankan npm test, npm run typecheck dan npm run build. Pengujian dengan Clerk asli dan Neon staging memerlukan environment tim dan izin terpisah.
