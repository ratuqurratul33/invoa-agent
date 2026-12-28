# Diagram teknis INVOA

[Panduan teknis](../technical-handover-raka.md) · [Lampiran PRD](../prd-alignment.md) · [Kamus kolom](../data-dictionary.md)

Buka file `.drawio` di diagrams.net atau Draw.io Desktop. Semua kotak, teks, panah dan ujung relasi dapat disunting. Versi PNG memudahkan review di GitHub. Gunakan orientasi potret untuk A1 dan lanskap untuk diagram lain. Perbesar PNG atau buka sumber untuk membaca detail.

## Aliran data

Diagram memakai notasi DFD dengan proses bersudut bulat, entitas eksternal persegi, penyimpanan terbuka di kedua sisi dan arus data bernama. Satu panah mewakili satu arah. Angka proses mengidentifikasi fungsi, sedangkan panah menunjukkan pertukaran data. E1 yang berulang selalu menunjuk pemilik yang sama.

| Diagram | Sumber | Pratinjau |
|---|---|---|
| A0 · Konteks produk | [Draw.io](dfd-system.drawio) | [PNG](dfd-system.png) |
| A1 · Enam proses produk | [Draw.io](dfd-business.drawio) | [PNG](dfd-business.png) |
| 00 · Konteks pencatatan bon | [Draw.io](dfd-context.drawio) | [PNG](dfd-context.png) |
| 01 · Proses pencatatan bon | [Draw.io](dfd-purchase.drawio) | [PNG](dfd-purchase.png) |

**A0 dan A1** menggambarkan sasaran produk. Enam pasangan arus K1–K6 tetap sama saat proses 0 diuraikan. Penyedia identitas, AI dan OCR dipandang sebagai layanan di dalam batas logis aplikasi. Mitra adalah data yang dikelola pemilik. Diagram ini tidak menyatakan bahwa semua layanan tersebut sudah terpasang.

| Penyimpanan A1 | Contoh tabel |
|---|---|
| D1 Data induk | `business_profiles`, `partners`, `ingredients` |
| D2 Kas dan stok | `cash_accounts`, `cash_movements`, `stock_movements`, `ingredients`, `ingredient_price_histories` |
| D3 Resep dan menu | `recipe_components`, `recipe_lines`, `menu_items`, `menu_compositions`, `menu_price_histories` |
| D4 Pengeluaran | `purchases`, `purchase_lines`, `expenses`, `ocr_drafts` |
| D5 Penjualan | `campaigns`, `campaign_items`, `invoices`, `invoice_lines`, `payments`, `receipts` |
| D6 Impor dan audit | `import_batches`, `import_rows`, `audit_logs` |

**00 dan 01** memodelkan subsistem bon secara terpisah. Keduanya memperinci bagian pembelian dari proses 3.0 di A1. Penomoran lokal dimulai dari 0. Arus F1–F4 tetap seimbang. D1 memuat referensi mitra, bahan dan akun. D2 memuat saldo, stok, mutasi dan riwayat harga. D3 mencakup pembelian, baris pembelian, draf dan audit. Draf sebelum konfirmasi merupakan tanggung jawab pemanggil. Ekstraktor yang tersedia memakai bon SVG sintetis.

![Aliran data pada pembelian](dfd-purchase.png)

## Model relasional

Keempat lembar menggunakan Crow’s Foot. Baca simbol di dekat tabel sebagai jumlah baris tabel tersebut untuk satu baris di sisi seberang. Dua garis berarti tepat satu, lingkaran dan garis berarti nol atau satu, lingkaran dan kaki bercabang berarti nol atau banyak. Tanda tanya pada kolom berarti boleh NULL. Kardinalitas mengikuti batas SQL, termasuk saat dokumen induk belum memiliki rincian.

| Lembar | Sumber | Pratinjau |
|---|---|---|
| 01 · Profil, persetujuan, impor | [Draw.io](erd-profile.drawio) | [PNG](erd-profile.png) |
| 02 · Pembelian, persediaan, kas | [Draw.io](erd-purchase.drawio) | [PNG](erd-purchase.png) |
| 03 · Resep, harga, promosi | [Draw.io](erd-menu.drawio) | [PNG](erd-menu.png) |
| 04 · Penjualan, pembayaran, kwitansi | [Draw.io](erd-sales.drawio) | [PNG](erd-sales.png) |

![Relasi penjualan](erd-sales.png)

Semua 28 tabel muncul setidaknya sekali. Hanya kolom utama ditampilkan. Tabel yang berulang merujuk objek fisik yang sama. Untuk menghindari garis silang, lembar 01 mencontohkan FK profil pada dua tabel. Sebanyak 23 FK profil lain serta referensi `ingredient_price_histories.approved_by` dan `menu_price_histories.changed_by` ke `users.id` dijelaskan dalam kamus data. FK gabungan tetap menyertakan `profile_id` walaupun diagram hanya menampilkan kolom pembeda.

Jika migrasi berubah, perbarui kamus dan kardinalitas terlebih dahulu. Setelah menyunting diagram, ekspor PNG dengan latar putih dan batas 18 piksel. Cocokkan kembali label arus konteks dengan diagram rinci serta PK, FK, NULL dan UNIQUE dengan migrasi.
