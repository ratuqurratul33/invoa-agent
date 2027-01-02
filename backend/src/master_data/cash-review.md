# Review gabungan backend kas dan pengeluaran

Branch ini meneruskan master data, inventory/HPP, lalu invoice dan pembayaran.
Untuk review gabungan, bandingkan branch terakhir dengan main terbaru setelah sinkronisasi.
Untuk melihat perubahan kas saja, bandingkan dengan feat/backend-invoices-payments.
Lihat juga [alur invoice](../invoices/README.md).

## Kontrak yang dipakai React

- GET /api/v1/expenses mengembalikan data.items dari purchases dan expenses, terbaru dahulu. Satu pembelian menghasilkan satu baris. ingredient_id dan qty_base hanya muncul untuk satu jenis bahan.
- POST /api/v1/expenses mencatat biaya operasional manual. Gunakan Bearer token dan Idempotency-Key yang sama ketika mengulang aksi. Contoh body berikut memakai ID akun contoh.

~~~json
{"title":"Listrik","amount_rp":100000,"cash_account_id":"kas","date":"2026-12-12","source":"MANUAL"}
~~~

- GET /api/v1/cash-accounts/{id}/movements mengembalikan data.items. ref_id menunjuk transaksi sumber. created_at pada respons mengikuti occurred_at mutasi. Tanggal biaya disimpan terpisah dari waktu pencatatan kas.

## Fokus review

**Raka** — Cocokkan saldo sebelum dan sesudah pembayaran masuk, pembelian bahan, serta biaya operasional. Biaya mengunci akun aktif dan menulis pengeluaran, saldo, mutasi keluar, audit serta hasil replay dalam satu transaksi. Saldo kurang menghasilkan 409 INSUFFICIENT_CASH. Biaya operasional tidak mengubah stok. Periksa juga pembelian multibahan agar total tidak terhitung dua kali.

**Kia** — Cek profil dari sesi, 404 untuk akun profil lain, penolakan sumber palsu, dan replay dua request paralel. Key sama dengan nominal berbeda harus menghasilkan 409. Lihat http_tests.rs untuk alur HTTP dengan dua profil.

Jalankan cargo test -- --include-ignored dari backend dengan TEST_DB yang menunjuk PostgreSQL lokal khusus pengujian. Jangan gunakan basis data produksi.
