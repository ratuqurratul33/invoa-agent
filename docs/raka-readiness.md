# Pemeriksaan rilis modul Raka

Gunakan panduan ini bersama [serah terima teknis](technical-handover-raka.md). Pemeriksaan lokal memakai data sintetis. Aplikasi masih memerlukan pengujian dengan API bisnis, sesi pengguna, tampilan React dan penyedia OCR di staging.

| Issue | Bukti yang diperiksa | Syarat sebelum rilis |
|---|---|---|
| #3 Database | Migrasi serentak, seed dua kali, verifikasi baca-saja, reset demo dan pemulihan cadangan | Pastikan target, akses, ruang indeks dan cadangan staging |
| #6 HPP | Uji kalkulator Rust dan pemeriksaan Clippy | Cocokkan angka API dan tampilan dengan [dataset pembanding](../modules/data-hpp/contracts/comparison-dataset.json) |
| #9 Integrasi frontend | Tipe klien dan panel, HTTP simulasi, respons draf, klarifikasi, jawaban dan kegagalan | Uji sesi, pergantian profil, pilihan kandidat, unggahan dan PDF di aplikasi |
| #10 Rilis | [Workflow CI](../.github/workflows/raka-quality.yml) menggunakan PostgreSQL sementara tanpa akses produksi | Periksa hasil CI pada commit yang akan dirilis, lalu lakukan uji staging |
| #12 OCR dan CSV | Pratinjau, koreksi, konfirmasi bersamaan, percobaan ulang dan pembatalan transaksi saat gagal | Uji penyedia OCR dan simpan versi pratinjau di server sebelum persetujuan |

## Cara menguji

Gunakan Node 22.20, Rust stable dengan rustfmt dan Clippy serta PostgreSQL 17 sementara. Jalankan perintah dalam workflow dari direktori yang ditunjuk tiap langkah. Untuk tes integrasi Node, `TEST_DB` harus mengarah ke server uji di `127.0.0.1` dengan izin membuat database. Tes Rust menambah skema tersendiri per kasus. Buang instance pengujian sesudah selesai.

- [Database](../modules/data-hpp/README.md) memakai koneksi langsung untuk migrasi. Gunakan `db:check` untuk mencocokkan host, port dan database. Seed, reset dan `db:verify` hanya untuk demo. Jangan menjalankannya pada data pengguna.
- [Integrasi frontend](../modules/frontend-integration/README.md) memakai klien agen dari checkout yang sama. Respons `answer` ditampilkan terpisah dari panel persetujuan. Kode galat API bisnis dan agen masih memiliki format berbeda.
- [OCR dan CSV](../modules/ocr-csv/README.md) membatasi unggahan dan meminimalkan isi audit OCR baru. Backend harus mengambil pratinjau yang tersimpan berdasarkan profil, ID dan versi. Jangan meneruskan objek pratinjau dari browser ke adapter konfirmasi.

## Rilis dan pemulihan

1. Pisahkan kredensial pengujian, staging dan produksi. Pakai akun migrasi hanya selama perubahan skema. Simpan penanda cadangan dan commit terakhir yang stabil. Uji pemulihan di target terpisah sebelum menyentuh data aktif.
2. Terapkan migrasi 0002 sebelum mengganti aplikasi. Pembuatan indeks biasa bisa menahan penulisan ke `audit_logs`. Ukur durasi pada salinan data dan pilih waktu sepi. Batas tunggu kunci 15 detik hanya membatasi waktu memperoleh kunci.
3. Pastikan `schema_migrations` memuat kedua versi dan `pg_indexes` memuat `idx_audit_confirmation_replay`. Periksa satu transaksi sintetis di staging, ulangi dengan kunci identik dan pastikan mutasi kas dan stok hanya sekali. Profil lain harus ditolak. Periksa rekonsiliasi terhadap saldo awal.
4. Pantau kegagalan penyimpanan, konflik versi, waktu tunggu kunci dan selisih saldo. Catat ID permintaan dan kode galat tanpa token, isi bon, sel CSV atau kredensial. Jika mutasi ganda atau selisih muncul, hentikan konfirmasi baru dan rekonsiliasi sebelum membuka akses kembali.
5. Jika migrasi gagal, transaksi dibatalkan. Periksa pemegang kunci sebelum mengulangi. Indeks bersifat tambahan dan bisa dipertahankan saat aplikasi dikembalikan ke versi sebelumnya. Versi lama tidak dapat membaca audit OCR ringkas untuk percobaan ulang. Pertahankan pembaca baru atau hentikan konfirmasi OCR sampai permintaan tertunda selesai diperiksa. Jangan mengirim ulang dengan kunci baru.
6. Jika data rusak, pulihkan cadangan ke database terpisah dan cocokkan transaksi yang terjadi setelah cadangan. Alihkan koneksi hanya setelah verifikasi dan persetujuan penanggung jawab rilis.
