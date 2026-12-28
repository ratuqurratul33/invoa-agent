# INVOA Agent · Serah terima teknis Raka

> [Pembaruan modul dan pemeriksaan rilis](raka-readiness.md) mencakup integrasi agen, migrasi 0002, verifikasi baca-saja dan batas unggahan. Dokumen ini membedakan versi awal dan perubahan modul sesudahnya.

**Acuan** [main pada 4143661](https://github.com/ratuqurratul33/readme_INVOA/tree/4143661), 27 Desember 2026. Studi kasus menggunakan data sintetis Mochi Hipud. Dokumen ini mencatat implementasi setelah penggabungan PR #17–#21 dan keputusan yang masih perlu disepakati bersama Ratu.

| Kebutuhan pembaca | Buka |
|---|---|
| Menyelaraskan PRD, SRS dan kriteria penerimaan | [Lampiran produk dan matriks cakupan](prd-alignment.md) |
| Memeriksa aliran data atau relasi tabel | [8 diagram Draw.io dan pratinjau hitam putih](diagrams/README.md) |
| Menulis kueri atau memeriksa nama kolom | [Kamus 28 tabel dan 271 kolom](data-dictionary.md) |
| Menjalankan dan memeriksa modul | [Panduan verifikasi](#verifikasi-lokal) |

## 1. Posisi implementasi

**Modul bisnis sudah masuk ke repositori. Aplikasi utama belum menghubungkan alur bisnis dari browser sampai PostgreSQL.** [React](../frontend/src/App.jsx) menampilkan halaman awal dan `/health` lokal. [Axum](../backend/src/main.rs) baru mendaftarkan `GET /health`. Hasil `{"status":"ok","service":"invoa-backend"}` berasal dari [handler](../backend/src/handlers.rs) tanpa kueri database.

| Komponen | Yang tersedia | Batas saat ini |
|---|---|---|
| [Frontend](../frontend/package.json) | React, Vite, React Router, JSX | Belum ada layar transaksi atau pemasangan panel bersama. Dependensi memakai `latest` dan belum ada lockfile di folder ini. |
| [Backend](../backend/Cargo.toml) | Rust 2021, Axum 0.7, Tokio, konfigurasi port | Belum ada dependensi ke crate bisnis. CORS masih permisif. |
| [Data dan seed](../modules/data-hpp/README.md) · [#18](https://github.com/ratuqurratul33/readme_INVOA/pull/18) | Migrasi PostgreSQL, fixture, seed, reset demo, pemeriksaan saldo dan stok | Runner Node dijalankan terpisah dari API Rust. |
| [Kalkulator](../modules/hpp-calculator/contracts/hpp-calculator-contract.md) · [#19](https://github.com/ratuqurratul33/readme_INVOA/pull/19) | Biaya batch, HPP, simulasi, margin, rekomendasi harga | Pemanggil menyediakan komposisi dan harga. Menyimpan perubahan harga memerlukan persetujuan terpisah. |
| [OCR dan CSV](../modules/ocr-csv/README.md) · [#20](https://github.com/ratuqurratul33/readme_INVOA/pull/20) | Draf bon sintetis, lima jenis CSV, koreksi, pembatalan, konfirmasi, penyimpanan PostgreSQL opsional | Model OCR nyata, penyedia pemetaan AI, penyimpanan draf aktif di server dan rute HTTP belum terpasang. |
| [Agen](../modules/agent-security/README.md) · [#17](https://github.com/ratuqurratul33/readme_INVOA/pull/17) | Verifikasi sesi, validasi alat, kontrol persetujuan, klien dan panel React | Crate memakai Rust 2024 dan Axum 0.8. Periksa tipe middleware saat dipasang pada Axum 0.7. |
| [Integrasi frontend](../modules/frontend-integration/README.md) · [#21](https://github.com/ratuqurratul33/readme_INVOA/pull/21) | Klien HTTP, pembacaan ulang data, pengendali panel | Aplikasi harus memasok rute, validasi respons, sesi dan komponen layar. Kontrak agen perlu diselaraskan. |

### Tiga layanan yang mudah tertukar

- `frontend/` menjalankan antarmuka React. Halaman `/health` hanya membuktikan bahwa rute React tampil.
- `backend/` menjalankan API Rust pada `SERVER_PORT`, default 8080. Periksa dengan `curl http://127.0.0.1:8080/health`.
- [Server Node di root](../src/server.ts) adalah alat uji lokal pada `127.0.0.1:3001`. Rutenya meliputi `GET /health`, `GET /api/demo/summary`, `POST /api/receipts/sample` dan `GET` atau `DELETE /api/receipts/{id}`. Operasi sampel menulis bon SVG sintetis dan draf OCR. Di sini kata *receipts* berarti bon unggahan, sedangkan tabel `receipts` menyimpan kwitansi pembayaran. Jangan mengekspos alat uji ini sebagai API publik.

## 2. Model data dan tata nama

Gunakan [migrasi 0001](../modules/data-hpp/migrations/0001_initial_schema.sql) sebagai acuan tabel dan kolom. [Migrasi 0002](../modules/data-hpp/migrations/0002_confirmation_replay.sql) menambahkan indeks pencarian konfirmasi pada `audit_logs`. Struktur tabel dan relasi pada ERD tetap sama. Gunakan [glosarium](../modules/data-hpp/GLOSSARY.md) untuk istilah pengguna. Dokumen ini mempertahankan skema aktif. Perubahan nama fisik memerlukan migrasi, pembaruan kueri, pengujian kompatibilitas serta rencana pemulihan.

| Istilah di [requirement database](requirements/database-requirements.md) | Implementasi SQL | Implikasi |
|---|---|---|
| `profiles` | `business_profiles` | `owner_user_id` menunjuk pengguna pemilik. |
| `roles`, `permissions` | Belum ada tabel tersendiri | Peran pelanggan atau pemasok bukan hak akses aplikasi. |
| `customers`, `suppliers` | `partners` | `role` bernilai `customer`, `supplier` atau `both`. Pilihan pelanggan dan pemasok memakai ID mitra. |
| `ingredient_price_history`, `hpp_bases` | `ingredients`, `ingredient_price_histories` | Bedakan harga aktif dan harga terakhir. `price_kind` memisahkan `base_hpp` dari `purchase_history`. |
| `menus`, `recipes`, `recipe_items` | `menu_items`, `menu_compositions`, `recipe_components`, `recipe_lines` | Satu komponen dapat dipakai oleh beberapa menu. |
| `invoice_items`, `purchase_items` | `invoice_lines`, `purchase_lines` | Setiap baris mengacu ke dokumen induk. |
| `ocr_documents`, `csv_imports` | `ocr_drafts`, `import_batches`, `import_rows` | Simpan kunci objek, hasil ekstraksi, pemetaan dan status baris sesuai sumber. |

**Konvensi untuk pengembangan berikutnya.** Pakai nama Inggris jamak dalam `snake_case` untuk tabel, `id` untuk PK entitas, `*_id` untuk referensi, `*_rp` untuk rupiah, `*_pct` untuk persen, `*_date` untuk tanggal bisnis dan `*_at` untuk waktu peristiwa. Contoh pengecualian yang sudah ada ialah PK `schema_migrations.version` dan kolom pelaku seperti `approved_by`. Hindari membuat tabel kedua hanya karena nama endpoint berbeda.

### Integritas yang harus dipertahankan

- Dari 28 tabel, 25 memiliki FK `profile_id` ke `business_profiles`. Tiga sisanya adalah `users`, `business_profiles` dan `schema_migrations`. Ambil profil dari sesi terverifikasi. Cocokkan pemilik dan profil sebelum membaca atau menulis. FK gabungan mencegah banyak referensi lintas profil, tetapi tidak menggantikan otorisasi kueri.
- Saldo kas dan nominal total memakai `BIGINT`. Kuantitas dasar memakai `NUMERIC(14,3)`, harga per unit `NUMERIC(14,4)`. Rust memakai skala 1.000 dan 10.000. Untuk Rp17,50/g, angka SQL adalah `17.5000` dan nilai harga berskala adalah `175000`. Jangan menampilkan angka berskala sebagai rupiah utuh.
- Pada seed, saldo dan stok awal sudah dicatat dalam mutasi pembukaan. Saat rekonsiliasi, jumlahkan mutasi bertanda termasuk pembukaan, atau mulai dari saldo awal dan abaikan mutasi pembukaan. Menjumlahkan keduanya akan menghitung dua kali.
- Tidak semua ID sumber memiliki FK. Contohnya `cash_movements.source_id` harus dibaca bersama `source_type` dan profil. Periksa hubungan logis tersebut saat rekonsiliasi.
- Jika menghapus kampanye, periksa FK gabungan `invoice_lines(profile_id, campaign_id)`. Aturan `ON DELETE SET NULL` dapat berbenturan dengan `profile_id NOT NULL` dan aturan sumber diskon. Pertahankan riwayat dengan mengakhiri periode kampanye sampai tim menguji kebijakan hapus.

## 3. Alur transaksi yang bisa diuji

### Pembelian gula melalui bon

1. Pakai [bon sintetis](../modules/ocr-csv/tests/fixtures/bon-gula-10kg.svg) pada profil `profile_mochi_hipud_demo`. `extract_purchase_draft` mencocokkan pemasok, bahan, jumlah, satuan, tanggal dan kas. Tampilkan ketidakpastian sebelum konfirmasi.
2. Tampilkan dampak pembelian 10 kg gula seharga Rp175.000. Perubahan melalui `revise_ocr_draft` harus memakai versi terbaru. Pembatalan tidak menulis pembelian.
3. Backend mengambil draf aktif milik sesi. Klien mengirim ID, versi dan kunci idempotensi. [Adapter PostgreSQL](../modules/ocr-csv/src/postgres_store.rs) mengunci profil, memeriksa hasil terdahulu dan memastikan saldo, stok serta harga acuan masih sesuai.
4. Satu transaksi mencatat pembelian dan rinciannya, mutasi kas keluar, penambahan stok, riwayat harga beli, draf disetujui dan audit. Jika penulisan gagal, seluruh perubahan dibatalkan. Nomor bon yang sama dari pemasok yang sama ditolak dalam profil tersebut.
5. Untuk permintaan yang hasilnya tidak diketahui setelah koneksi putus, gunakan kunci yang sama. Bila versi berubah, buat pratinjau baru. Jika hanya tampilan saldo gagal dimuat, baca ulang data tanpa mengirim pembelian lagi.

| Angka pembanding | Sebelum | Setelah pembelian |
|---|---:|---:|
| Kas Utama | Rp1.000.000 | Rp825.000 |
| Gula pasir | 5.000 g | 15.000 g |
| Harga dasar HPP | Rp15/g | Rp15/g |
| Harga beli terakhir | Rp15/g | Rp17,50/g |

### HPP Mochi Original Box

Untuk [dataset pembanding](../modules/data-hpp/contracts/comparison-dataset.json), satu batch menghasilkan 10 porsi. Gula 1.000 g × Rp15 dan tepung 1.500 g × Rp22 menghasilkan biaya Rp48.000. Bagi 10, lalu tambahkan kemasan Rp1.500 per porsi. Harga jual Rp20.000.

| Ukuran | Harga dasar aktif | Simulasi harga gula Rp17,50/g |
|---|---:|---:|
| Biaya batch | Rp48.000 | Rp50.500 |
| HPP per porsi | Rp6.300 | Rp6.550 |
| Food cost = HPP ÷ harga jual | 31,50% | 32,75% |
| Margin kotor = (harga jual − HPP) ÷ harga jual | 68,50% | 67,25% |

Gunakan `apply_tool_input` dan `calculate_menu_hpp` dari kalkulator server. Persentase memakai dua angka desimal. Rekomendasi harga jual dibulatkan ke atas sesuai [kontrak kalkulator](../modules/hpp-calculator/contracts/hpp-calculator-contract.md). Contoh SRS 11.3 memiliki komposisi berbeda. Jangan menggunakannya untuk memeriksa seed ini.

### Impor CSV

[Parser](../modules/ocr-csv/src/csv_import.rs) memetakan header secara lokal bila saran AI tidak tersedia. Batas default 100 baris data dan 24 kolom. Tampilkan status valid, duplikat dan gagal. [Adapter](../modules/ocr-csv/src/postgres_csv.rs) mengevaluasi ulang data mentah beserta koreksi dalam transaksi. Hanya baris valid yang membentuk data bisnis. Status setiap baris masuk ke `import_rows`.

| Jenis | Identitas duplikat baris | Efek konfirmasi |
|---|---|---|
| `customer` | Nama pelanggan yang dinormalisasi | Tambah mitra pelanggan. Periksa nama sama untuk orang berbeda. |
| `material` | Nama bahan | Konversi kg ke g atau liter ke ml, buat harga dasar dan mutasi stok awal bila positif. |
| `recipe` | Menu dan bahan | Kelompokkan komponen dalam satu menu. Bahan harus tersedia dan harga jual harus lengkap. |
| `invoice` | Nomor invoice dan nama item | Gabungkan beberapa item dalam satu invoice historis dengan header konsisten. Tidak membuat pembayaran, kas masuk atau pengurangan stok. |
| `expense` | Judul, tanggal dan nominal | Mode berjalan mengurangi kas terpilih. Mode historis mempertahankan saldo. Rekening tidak termasuk kunci duplikat. |

Periksa per rekening melalui `impact.cash_by_account`. Untuk beberapa rekening, dua angka saldo tunggal tidak mewakili seluruh transaksi. Sidik berkas unik per profil dan jenis data melengkapi pemeriksaan per baris. Pengulangan konfirmasi batch yang sama memakai kunci, versi, jenis dan sidik berkas yang sama.

### Invoice langsung dan pembayaran

Skema mendukung `draft`, `unpaid`, `paid` dan `cancelled`. Batas unik pada `payments.invoice_id` dan `receipts.payment_id` membatasi masing-masing relasi menjadi paling banyak satu. Pemeriksaan nominal penuh dan penerbitan kwitansi secara atomik masih perlu diterapkan di layanan bisnis.

[ADR-0001](../modules/data-hpp/docs/adr/0001-invoice-stock-deduction-on-issue.md) **masih diusulkan**. Usulan mengurangi stok saat terbit, mengembalikannya ketika invoice terbit dibatalkan, dan tidak mengurangi lagi saat pembayaran. Invoice contoh `INV-MH-2026-0001` sebesar Rp40.000 berstatus `unpaid` dan historis. Gunakan invoice baru untuk menguji siklus stok dan kas berjalan.


## 4. Kontrak antarmodul dan keputusan integrasi

| Titik temu | Kondisi integrasi | Keputusan yang dibutuhkan |
|---|---|---|
| Rute publik | [Requirement API](requirements/api-requirements.md) memakai awalan `/api/v1`. [Klien agen](../modules/agent-security/web/src/lib/agentClient.ts) memakai `/api/agent/drafts` dan akhiran `/{id}/revise`, `/{id}/approve`, `/{id}/cancel`, semuanya POST. | Ratu dan Rizkia menetapkan path publik dan cara menangani versi. Belum ada router bisnis di Axum. |
| Bentuk sukses | Dokumen API membungkus hasil dalam `success/data/message/request_id`. [Contoh agen](../modules/agent-security/contracts/api-contract.md) mengirim draf langsung. [Tipe agen](../modules/agent-security/web/src/types.ts) mendefinisikan `kind` berupa `draft`, `clarify` atau `answer`. | Konfirmasi format HTTP bersama tim backend. [Pengendali panel](../modules/frontend-integration/src/panel.ts) menerima draf langsung dan ketiga jenis respons. Tampilkan jawaban informasional di luar panel persetujuan. |
| Galat | [Klien API bisnis](../modules/frontend-integration/README.md#galat-api) membaca `errors[0].code` atau `code` dan memetakan `STALE_DATA` ke `CONFLICT_VERSION`. Klien agen masih membaca kode tingkat atas. | Petakan konflik ke pembuatan pratinjau baru. Pertahankan pembeda sesi, hak profil, saldo kurang dan kegagalan model. Jangan tampilkan rincian internal. |
| Konfirmasi | [Klien integrasi](../modules/frontend-integration/src/api.ts) mengirim `expected_version` dan `Idempotency-Key: <id>:v<versi>`. Rute usulan impor masih generik. | Tetapkan letak ID batch atau draf. Ambil objek terbaru di server, lalu cek profil, status, versi dan dampak. Jangan menerima total akhir dari browser sebagai bukti persetujuan. |
| Identitas | [Requirement keamanan](requirements/security-requirements.md) menyebut JWT secret. [Verifier agen](../modules/agent-security/rust/src/auth.rs) memakai Clerk RS256. Pemilik SQL memakai `users.id`. | Sepakati penerbit, pemetaan identitas eksternal ke pengguna internal dan penolakan lintas profil. Jangan memakai akun seed untuk login publik. |
| Penyimpanan | `PostgresImportStore` memakai klien sinkron. Server Rust memakai Tokio. Ledger agen memakai memori proses. | Jalankan pekerjaan sinkron di worker blocking atau pilih adapter asinkron. Untuk transaksi agen, simpan hasil idempotensi secara persisten. |
| Riwayat percakapan | `agent_plans` menyimpan rencana, versi, dampak dan keputusan. Belum ada `voa_threads`, `voa_messages` atau `approval_drafts` terpisah. | Tentukan kebutuhan riwayat percakapan dan retensi sebelum menambah tabel. |

### Perilaku antarmuka

Buat satu store dan panel per sesi. Saat pengguna berganti profil atau logout, panggil `dispose()` pada keduanya. [Peta pemuatan ulang](../modules/frontend-integration/src/data.ts) hanya memuat ulang sumber yang pernah dibuka. Pembelian memengaruhi pengeluaran, stok, HPP, kas dan dashboard. Pembayaran memengaruhi invoice, kas dan dashboard. Simpan item invoice yang belum dikirim dalam state form agar penambahan Mitra tidak menghapusnya.

Untuk bon dan CSV, kirim `FormData` tanpa memaksakan batas multipart. Untuk PDF privat, klien memeriksa tipe konten dan awalan `%PDF-`. Bila server memberikan URL bertanda tangan melalui redirect, sepakati alur terpisah karena klien saat ini menolak redirect. Validasi otorisasi dan jenis berkas tetap tanggung jawab server.

### Risiko yang perlu diuji sebelum rilis

1. Uji [filter Rust](../modules/agent-security/rust/src/guard.rs) dengan alamat sintetis di akhir kalimat, misalnya `Hubungi a@example.com.`. Titik akhir dapat membuat pemeriksaan domain gagal mendeteksi alamat. Periksa juga apakah [filter web](../modules/agent-security/web/src/lib/guard.ts) menolak karakter pengubah arah Unicode sebelum normalisasi. Jangan mengirim teks mentah atau sampel pelanggan ke layanan eksternal.
2. Ulangi [tes kontrak agen](../modules/frontend-integration/tests/agent-contract.mjs) dengan layanan nyata di staging. Periksa klarifikasi tanpa pilihan dan koneksi terputus saat menyetujui. Jangan menawarkan input manual bila hasil transaksi belum diketahui.
3. Uji klik ganda, dua tab, pengulangan setelah koneksi putus, konflik saldo dan transaksi yang gagal di tengah. Adapter impor memakai `audit_logs.trace_id` untuk menemukan hasil terdahulu. Simpan audit dan draf OCR yang disetujui selama masa percobaan ulang. Lihat [batas dan penyimpanan](../modules/ocr-csv/README.md#batas-input-dan-penyimpanan).
4. Batasi origin CORS ke frontend yang disetujui. Periksa format dan ukuran unggahan pada server. SVG contoh hanya untuk pengujian internal. Hindari URL unduhan privat di log.

## Verifikasi lokal

Jalankan dari root repositori. Gunakan Node.js 22.20 atau versi kompatibel dengan skrip TypeScript, npm, Rust yang mendukung edisi 2024, dan PostgreSQL sementara. Jalankan instalasi di checkout pengujian. Perintah berikut merupakan panduan reproduksi. Catatan hasil aktual ada di akhir.

### Pemeriksaan tanpa koneksi ke Neon

```sh
npm ci
npm run build
npm test
npm --prefix modules/frontend-integration ci
npm --prefix modules/frontend-integration run typecheck
npm --prefix modules/frontend-integration test
npm --prefix modules/agent-security/web ci
npm --prefix modules/agent-security/web run typecheck
npm --prefix modules/agent-security/web test
cargo test --locked --manifest-path modules/hpp-calculator/Cargo.toml
cargo test --locked --manifest-path modules/ocr-csv/Cargo.toml
cargo test --locked --manifest-path modules/agent-security/rust/Cargo.toml
```

Untuk tes silang, masuk ke `modules/frontend-integration` dan jalankan `npm run test:agent`. Tes membaca kontrak dan klien di `../agent-security` dengan HTTP simulasi. Untuk memulai dua aplikasi utama, jalankan `cargo run` dari `backend/` dan `npm install` lalu `npm run dev` dari `frontend/` di terminal terpisah. Gunakan URL yang dicetak Vite. Build TypeScript root tidak membangun aplikasi React.

### Konfigurasi per proses

| Pemakai | Nama variabel | Batas penggunaan |
|---|---|---|
| Browser | `VITE_API_BASE_URL` | URL publik yang direncanakan. Jangan memasukkan rahasia ke variabel Vite. |
| Rust | `SERVER_PORT`, `DATABASE_URL` | Port default 8080. Membaca URL di konfigurasi belum membuktikan koneksi. |
| Agen | `CLERK_ISSUER`, `CLERK_JWT_KEY`, `APP_ORIGIN` | Dipakai saat verifier diinisialisasi. |
| Migrasi | `DATABASE_URL_UNPOOLED`, `DATABASE_URL_DIRECT`, `DATABASE_URL` | Urutan pilihan dari kiri ke kanan. Gunakan koneksi langsung ke database uji. |
| Server Node | `HOST`, `PORT`, `DATABASE_URL`, `DEMO_PROFILE_ID` | Hanya alat uji lokal. |
| Penyimpanan objek | `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `NEON_STORAGE_BUCKET` | Khusus server. Bucket bawaan `uploads`. Batasi akses sesuai kebutuhan. |
| Tes PostgreSQL Rust | `TEST_DB`, `DATA_HPP` | Database lokal sekali pakai dan path absolut ke `modules/data-hpp`. Tes menggunakan `NoTls`. |

[Runner migrasi](../modules/data-hpp/scripts/db.mjs) mempertahankan variabel proses yang sudah diatur, kemudian membaca `.env.local` di modul dan root, disusul `.env` di modul dan root. Pastikan tidak ada variabel prioritas lebih tinggi yang menunjuk lingkungan lain.

### Urutan persiapan data

1. Konfirmasi host, nama database dan branch pengujian secara privat. Jalankan `npm run db:check` lalu cocokkan target. Hentikan bila target berbeda.
2. Jalankan `npm run db:migrate`. Runner mencatat versi dalam `schema_migrations` dan melakukan rollback bila migrasi gagal. Tambahkan migrasi bernomor baru untuk perubahan selanjutnya.
3. Jalankan `npm run db:seed` lalu `npm run db:verify` sebelum menjalankan transaksi demo. Pemeriksaan mengharapkan kondisi awal. Setelah transaksi berjalan, bandingkan hasil dengan skenario terkait.
4. Untuk pengujian Rust terisolasi, atur `TEST_DB` dan `DATA_HPP`, lalu jalankan `cargo test --locked --manifest-path modules/ocr-csv/Cargo.toml --features postgres --test postgres -- --ignored`. Setiap kasus membuat skema terpisah. Buang database sementara setelah pengujian.
5. **Reset menghapus data.** [SQL reset](../modules/data-hpp/seed/reset_mochi_hipud.sql) menyebut profil `profile_mochi_hipud_demo` dan pengguna `user_owner_mochi` secara literal. Runner menolak profil lain. SQL memeriksa kepemilikan dan penanda `is_demo`. Jika perlu memulihkan demo yang memang boleh dibuang, verifikasi target dan cadangan sebelum `npm run db:reset -- --confirm-reset host:port/database`, kemudian seed dan verifikasi ulang. Pemulihan data pengguna memerlukan backup tersendiri.

### Serah terima rilis

Catat SHA kandidat, URL preview frontend dan backend, versi migrasi, hasil cek sesi, bukti uji desktop serta ponsel dan persetujuan Ratu. Pisahkan data preview dari produksi. Jika pengujian gagal, hentikan promosi, kembalikan aplikasi ke build kompatibel sebelumnya dan periksa status migrasi sebelum memulihkan data. Mengembalikan kode tidak membatalkan transaksi bisnis.

### Bukti pemeriksaan dokumentasi

Pada salinan `4143661`, delapan tes statis dari `npm test` lulus. Migrasi dan seed dijalankan langsung dengan `psql` di PostgreSQL 17 lokal tanpa jaringan eksternal. Katalog menghasilkan 28 tabel, 271 kolom dan 54 FK. Kas awal Rp1.000.000 dan stok gula 5.000 g sesuai dataset. Pemeriksaan ini tidak mencakup deployment, Neon produksi atau pengujian UI menyeluruh.
