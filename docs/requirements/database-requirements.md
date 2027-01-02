# Database Requirements

## Platform

Database utama adalah Neon PostgreSQL. Backend Rust mengakses database melalui connection string `DATABASE_URL`. Migration dijalankan oleh tim backend dan perubahan schema wajib melalui migration yang dapat diulang secara aman.

## Entitas utama

Daftar konsep domain. Sebagian seperti roles, permissions dan histori percakapan masih berupa kebutuhan logis. Verifikasi tabel fisik di migration Raka.

| Entitas | Fungsi |
|---|---|
| `users` | Identitas akun dan credential reference |
| `business_profiles` | Profil kedai dan pemilik |
| `roles`, `permissions` | Hak akses |
| `cash_accounts` | Kas Tunai dan Bank Demo |
| `cash_movements` | Mutasi masuk/keluar yang sudah disetujui |
| `partners` | Entitas pihak luar dengan role `customer`, `supplier`, atau `both` |
| `ingredients` | Bahan, satuan, dan status aktif |
| `ingredient_price_histories` | Riwayat harga beli |
| `hpp_bases` | Versi dasar HPP yang disetujui |
| `menu_items`, `menu_compositions`, `recipe_components`, `recipe_lines` | Menu dan komposisi resep |
| `invoices`, `invoice_lines` | Invoice dan item invoice |
| `payments`, `receipts` | Pembayaran penuh dan kwitansi |
| `purchases`, `purchase_lines` | Pembelian bahan |
| `campaigns` | Campaign dan diskon |
| `ocr_drafts` | Dokumen OCR dan draft hasil baca |
| `import_batches`, `import_rows` | Riwayat import dan hasil validasi |
| `voa_threads`, `voa_messages`, `agent_plans` | Percakapan AI dan draft approval |
| `audit_logs` | Jejak perubahan read-only |

## Istilah Mitra dan Supplier

Database memakai satu tabel `partners`, tetapi produk membedakan penggunaannya:

- `customer`: Mitra/Pelanggan yang menerima invoice atau membeli produk.
- `supplier`: tempat atau organisasi sumber pembelian/pengeluaran.
- `both`: entitas yang dapat berperan sebagai customer dan supplier.

Di frontend, label `Mitra` tidak menggantikan `Supplier`. Invoice memakai `customer_id`, sedangkan purchase/expense dapat memakai `supplier_id`; keduanya direferensikan ke `partners` dan divalidasi berdasarkan role.

## Aturan integritas

- Semua tabel bisnis memiliki `profile_id` untuk isolasi data kedai.
- Data yang sudah dipakai transaksi tidak dihapus permanen; gunakan status nonaktif.
- Nilai uang disimpan sebagai integer rupiah atau tipe numeric yang konsisten.
- Kuantitas dan satuan wajib konsisten dengan bahan/menu.
- Invoice operasional lunas memiliki satu pembayaran penuh. Pembayaran ganda ditolak.
- `cash_movements` memiliki unique reference untuk mencegah mutasi ganda.
- Versi HPP disimpan terpisah dari harga beli aktual.
- Audit log mencatat actor, source (`MANUAL`, `CSV`, `OCR`, `AI`), action, before, after, dan timestamp.

## Batas transaksi database

Pembayaran penuh, pembelian bahan, approval HPP, dan konfirmasi import harus memakai database transaction. Jika salah satu langkah gagal, semua perubahan di-rollback.

## Index minimum

Index diperlukan untuk `profile_id`, status invoice, due date, cash account, ingredient name, menu name, audit timestamp, dan idempotency key.

## Catatan contoh UI

Dataset “Kedai Demo” dari design system hanya digunakan sebagai contoh tampilan dan acceptance test. Dataset tersebut belum menjadi seed atau data lokal di branch ini.

## Target migration terpisah bersama Raka dan Kia

- Pertahankan PK internal `users.id`. Tambahkan `users.clerk_user_id` unik dari JWT `sub` yang tervalidasi. Izinkan `password_hash` NULL untuk Clerk. Migration awal masih mewajibkan hash. Jangan membuat password dummy atau menautkan otomatis lewat email.
- Audit constraint dan replay yang ada sebelum merancang satu tabel idempotensi bersama. Pastikan keunikan `(profile_id, operasi, idempotency_key)`, fingerprint target dan payload, serta hasil replay tersimpan konsisten dengan transaksi bisnis.
- Verifikasi dukungan versi harga bahan/menu, bukti penyerahan untuk pembatalan, dan konversi presisi sesuai [API](api-requirements.md). Perubahan harga dasar berlaku per bahan dalam satu usaha. Pertahankan nilai historis invoice.

## Invoice dan kwitansi v1

Maksimal satu pembayaran penuh per invoice dan satu kwitansi per pembayaran. Gunakan delivered_at, snapshot item, versi harga, dan nomor unik per profil. Koordinasikan perubahan schema dengan Raka sebelum migration. Lihat [aturan invoice v1](api-requirements.md#aturan-invoice-v1).
