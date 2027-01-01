# Verifikasi data dan kontrak v1 untuk #33

Acuan [#30](https://github.com/ratuqurratul33/invoa-agent/pull/30) pada `8fed76d`, [API v1](requirements/api-requirements.md) dan [PR #35](https://github.com/ratuqurratul33/invoa-agent/pull/35) pada `459b245`. Pemeriksaan menggunakan PostgreSQL 17 lokal dan data sintetis. Integrasi backend dan persetujuan tim masih diperlukan.

## Perbandingan PR #35 dengan #30

| Prioritas | Bukti di commit #35 | Dampak dan penanggung jawab |
|---|---|---|
| P0 | `backend/src/routes.rs:46–58` memakai pending_identity untuk session dan profile. Pool pada `database.rs` memakai connect_lazy. | Login valid masih menerima 503 DATA_UNAVAILABLE. Ratu perlu menambahkan lookup, memeriksa akses dan menguji query nyata. Health 200 belum membuktikan akses database. |
| P1 | `backend/src/middleware.rs:24–40` memeriksa satu header yang tidak kosong. | PATCH belum membandingkan target dan payload atau menyimpan hasil. Pakai transaksi di bawah untuk setiap aksi. |
| P1 | `backend/src/errors.rs:18–25` memetakan autentikasi gagal ke AUTH_INVALID. | Kia perlu membedakan token kedaluwarsa untuk AUTH_EXPIRED (#34). |
| Sesuai sebagian | `routes.rs:13–44` mengatur CORS, Authorization, Idempotency-Key dan X-Request-Id. | Preflight dan penolakan header diuji. Rute transaksi bisnis dan persetujuan belum terpasang. |

## Identitas dan percobaan ulang untuk Kia dan Ratu

0003 mempertahankan ID internal dan hash lama. Hubungkan sub Clerk ke akun melalui provisioning eksplisit. Dilarang memasangkan melalui email. Email dan nama masih wajib untuk akun baru. Gunakan sub JWT terverifikasi sebagai parameter. Tolak hasil kosong. Jika ada beberapa profil, perlukan pilihan profil yang hak aksesnya telah diverifikasi. Jangan memakai fallback sub sebagai profile_id.

```sql
SELECT u.id AS user_id, p.id AS profile_id
FROM users AS u JOIN business_profiles AS p ON p.owner_user_id = u.id
WHERE u.clerk_user_id = $1;
```

0004 menambah api_idempotency. API tetap bertanggung jawab atas autentikasi, otorisasi dan pembatasan akses database. Gunakan satu koneksi dan transaksi READ COMMITTED untuk seluruh urutan berikut.

1. Validasi izin termasuk untuk retry. Tetapkan operasi dari handler, target dari ID atau koleksi, dan payload JSONB setelah normalisasi. Pertahankan tipe dan skala angka yang konsisten. Gunakan satu kunci per aksi. Maksimum 256 byte untuk kunci dan 128 byte untuk operasi.
2. Jalankan `SELECT * FROM claim_api_request($1,$2,$3,$4,$5)` dengan profil, operasi, kunci, target dan payload. Hasil satu baris berarti gunakan response_status dan response_body tanpa mengulang mutasi. SQLSTATE P0409 berarti rollback dan HTTP 409 DUPLICATE_REQUEST. Nol baris berarti lanjutkan mutasi.
3. Simpan perubahan dan hasil sukses melalui `SELECT complete_api_request($1,$2,$3,$4,$5)` dengan profil, operasi, kunci, status HTTP dan JSONB hasil bisnis minimal. Hindari token, data bon mentah dan informasi sensitif. Buat request_id baru untuk setiap respons. Commit sebelum mengirim respons. Rollback saat gagal. Trigger menolak klaim tanpa hasil saat commit.
4. Pertahankan replay lama OCR dan CSV untuk permintaan sebelumnya. Modul tersebut memakai audit_logs dan transaksi sendiri. Jangan membungkusnya dengan transaksi lain yang bisa commit terpisah. Migrasikan ke satu transaksi sebelum beralih. Pada payments, purchases, expenses dan agent_plans masih ada UNIQUE(profile_id, idempotency_key). Jangan menyalin kunci mentah lintas operasi ke kolom lama. Sepakati transisi dan retensi sebelum rilis.

## HPP dan stok

0005 memisahkan price_version bahan dari base_price_version histori. Gunakan expected_version pada baris bahan untuk base_price, atau baris menu untuk selling_price. Periksa profil dan relasi bahan dengan menu sebelum UPDATE bersyarat. Jika versi berubah kembalikan STALE_DATA. Trigger memperbarui price_version saat harga berubah. Persetujuan harga dasar juga perlu menaikkan base_price_version dan mencatat histori dalam transaksi yang sama. Harga menu lain dan invoice historis tetap. [Contoh pembulatan HPP](../modules/hpp-calculator/README.md) memakai biaya per porsi dalam rupiah, lalu rekomendasi komersial naik ke kelipatan Rp500. Perhitungan Rust saat ini masih menggunakan f64. Uji contoh tidak menjamin presisi desimal untuk semua input.

0006 menyediakan `apply_invoice_stock(profile, invoice, 'issue', usage)`. Backend harus menghitung usage dari resep dan baris invoice tervalidasi, agregat per ID bahan, misalnya `{"ing_gula":200,"ing_tepung_ketan":300}` dalam satuan dasar. Jangan menerima kuantitas konsumsi dari klien. Penerbitan langsung membuat draft internal lalu memanggil helper dalam transaksi yang sama. Pembayaran tidak memanggil helper lagi. Pembatalan memakai `apply_invoice_stock(profile, invoice, 'cancel')` tanpa usage. Untuk unpaid, stok dikembalikan dari mutasi asli. Pembatalan draft tidak mengubah stok. Tandai delivered_at saat serah terima. Verifikasi bukti penyerahan invoice lama sebelum mengaktifkan pembatalan. Tanpa catatan pengeluaran stok, pembatalan unpaid ditolak.

## Serah terima untuk Salma (#32)

Panggil `readInvoices(api, signal, { page: 1, limit: 10, status: "paid", q: "Sari" })`. Abaikan status untuk semua invoice. Tampilkan items secara langsung dan gunakan totalItems serta totalPages. Reset page saat filter berubah, batalkan permintaan lama dan tangani totalPages nol. Hasil halaman 101 valid. Integrasi komponen menunggu #32. Pertahankan sumber agregat dashboard karena jumlah dan nilai tiap status tidak dapat dihitung dari satu halaman. readInvoiceSnapshot masih mengambil daftar lengkap untuk pemakai lama. Pastikan aksi simpan draft tidak memanggil POST /invoices yang langsung menerbitkan.

## Verifikasi dan pemulihan

- Dari root gunakan `npm ci --ignore-scripts`, `npm test`, lalu `node --test modules/data-hpp/scripts/test/*.integration.mjs` dengan TEST_DB khusus PostgreSQL lokal di 127.0.0.1 yang dapat membuat database sementara. Hasil lokal 8 tes data dan 18 tes PostgreSQL lulus termasuk transaksi serentak, rollback, perubahan profil, harga lintas menu, pembayaran dan pembatalan. Pembayaran diuji lewat status paid di database, belum lewat HTTP.
- Dari frontend gunakan `npm ci --ignore-scripts` dan `npm test`. Hasil 14 tes lulus dengan HTTP simulasi. Build preview demo lulus dengan peringatan ukuran bundel.
- `cargo test --locked` dari modules/hpp-calculator lulus 14 tes. Perintah yang sama di backend commit #35 lulus 5 tes. Belum menguji JWT Clerk nyata atau login end-to-end.
- Migrasi 0001 sampai 0006, seed, verifikasi, dump dan restore ke database lokal terpisah berhasil. Ulangi di staging terisolasi dengan cadangan. ALTER TABLE dapat menahan penulisan. Jangan seed/reset production. Untuk rollback, hentikan operasi tulis baru dan pertahankan hasil replay. Backend lama yang mewajibkan password_hash tidak aman digunakan untuk akun Clerk tanpa hash. Hindari menghapus kolom atau mengisi hash palsu. Pulihkan ke target terpisah dan rekonsiliasi mutasi sesuai [panduan rilis](raka-readiness.md).
