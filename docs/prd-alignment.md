# Lampiran PRD · INVOA untuk Mochi Hipud

**Status** Usulan penyelarasan untuk Ratu dan tim berdasarkan [implementasi 4143661](technical-handover-raka.md). [PRD utama](../product-specs/PRD-INVOA-AGENT.md) dan [SRS 1.3](../product-specs/SRS-INVOA-AGENT.md) tetap menjadi dokumen produk tim. Tabel di bawah membedakan kebutuhan pemilik dari bukti implementasi.

## Masalah dan hasil yang diharapkan

Pemilik perlu tahu apakah pembelian bahan mengubah biaya produksi, berapa kas yang tersedia dan invoice mana yang belum dibayar. Perubahan harga beli sering mendahului keputusan untuk mengganti harga dasar atau harga jual. Jika ketiganya disamakan, pemilik kehilangan kesempatan membandingkan dampaknya.

INVOA perlu menunjukkan dampak sebelum penyimpanan, mempertahankan harga aktif sampai pemilik menyetujui perubahan, serta membedakan tagihan dari uang yang sudah diterima. Pembayaran berlangsung di luar aplikasi. Pemilik mencatat hasilnya. Transfer bank, penagihan otomatis dan pengiriman pesan kepada pelanggan berada di luar cakupan ini.

![Batas aplikasi dan data yang dipertukarkan pemilik](diagrams/dfd-system.png)

[DFD proses bisnis](diagrams/dfd-business.png) · [Sumber Draw.io](diagrams/dfd-system.drawio)

## Skenario penerimaan utama

### A. Pembelian dan HPP

Pemilik mengunggah bon gula 10 kg Rp175.000, memeriksa tanggal dan pemasok, lalu memilih Kas Utama. Sebelum konfirmasi, saldo masih Rp1.000.000 dan stok gula 5 kg. Setelah konfirmasi, saldo menjadi Rp825.000 dan stok menjadi 15 kg. Mengulang permintaan yang sama mempertahankan kedua angka itu.

Menu Mochi Original Box tetap menampilkan HPP aktif Rp6.300. Dengan harga baru, simulasi menunjukkan Rp6.550 dan food cost 32,75%. Menutup simulasi tidak mengubah harga aktif atau harga jual. Jika stok atau saldo berubah sebelum konfirmasi, tampilkan alasan dan minta pengguna meninjau ulang.

### B. Mitra, invoice dan kwitansi

Pemilik mengisi item invoice lalu menambah pelanggan melalui formulir Mitra. Setelah menyimpan pelanggan, semua item masih ada dan pelanggan baru langsung terpilih. Terbitkan invoice baru dengan dua item. Periksa diskon per item, dasar pajak setelah diskon, pajak dan total. Invoice yang belum dibayar tidak menambah kas.

Setelah menerima pelunasan di luar aplikasi, pemilik memilih tempat kas lalu mencatat pembayaran penuh. Saldo bertambah sebesar total satu kali. Invoice tetap tersedia dan kwitansi memiliki nomor sendiri. Ulangi konfirmasi untuk memastikan tidak terbentuk pembayaran kedua. Uji pembatalan invoice terbit secara terpisah sesudah keputusan stok disahkan.

### C. Impor dan bantuan agen

Pemilik meninjau lima [contoh CSV](../modules/data-hpp/fixtures/csv). Periksa dua baris valid, satu duplikat dan satu galat per berkas pada keadaan awal seed. Uji koreksi sebelum simpan, batal, pengiriman ulang dan konflik versi. Invoice historis Lunas tidak menghasilkan pemasukan, mutasi kas atau pengurangan stok baru.

Uji nama bahan ambigu, pertanyaan yang hanya memerlukan jawaban dan perintah yang menghasilkan draf. Agen perlu meminta klarifikasi bila pilihannya ambigu. Pertanyaan informasional tidak membuka persetujuan transaksi. Saat layanan AI gagal, pemilik tetap bisa memakai formulir manual.

## Cakupan layar dan bukti

| Layar atau fungsi | Kriteria yang dilihat pemilik | Bukti pada modul | Pekerjaan sebelum penerimaan |
|---|---|---|---|
| Dashboard | Ringkasan berubah setelah transaksi dan tetap sama setelah refresh | Aturan pemuatan ulang di #21 | Agregasi server dan layar aktual |
| Mitra | Pelanggan dan pemasok dapat dicari, draft invoice tidak hilang | `partners` di #18, impor pelanggan di #20 | Pencarian, form dan pilihan navigasi |
| Pengeluaran | Saldo turun sekali, stok bertambah hanya untuk pembelian bahan | Draf OCR dan transaksi PostgreSQL di #20 | Unggah nyata, pembelian manual dan tampilan koreksi |
| Menu & HPP | Harga aktif dan simulasi terlihat terpisah | Perhitungan #19 | Sambungkan API dan persetujuan harga |
| Bahan & Stok | Satuan seragam, harga dan mutasi bisa ditelusuri | Skema #18 dan transaksi #20 | Daftar, edit, riwayat dan validasi UI |
| Invoice & Kwitansi | Terbit, lunas, batal, tunai dan dua PDF | Batas unik SQL dan impor historis | Layanan transaksi, PDF privat dan aturan stok |
| Kas & Laporan | Saldo tiap rekening cocok dengan mutasi dalam periode yang dipilih | Seed dan pratinjau kas per rekening | Filter, laporan serta rekonsiliasi UI |
| Campaign & Diskon | Hanya promo yang berlaku diterapkan, diskon dan pajak konsisten | Tabel dan batasan SQL | Mesin aturan di server dan form |
| Panel agen | Bisa dibuka dari setiap layar, rencana dapat direvisi atau dibatalkan | Panel #17, pengendali #21 dan [tes kontrak HTTP simulasi](../modules/frontend-integration/tests/agent-contract.mjs) | Pasang di layout dan uji respons API nyata, sesi serta perpindahan menu |

## Keputusan untuk rapat sinkronisasi

| Pertanyaan | Usulan untuk ditinjau | Dokumen yang perlu diselaraskan |
|---|---|---|
| Tujuh atau delapan menu? | Ikuti delapan menu SRS bila Mitra menjadi halaman mandiri. Jika tim memilih tujuh, tentukan akses Mitra dari invoice dan pengeluaran. | [Issue #9](https://github.com/ratuqurratul33/readme_INVOA/issues/9), [Kanban](../product-specs/KANBAN-INVOA.md), [frontend](requirements/fe-requirements.md) |
| Kapan stok berkurang? | Kurangi saat terbit, pulihkan saat pembatalan yang sah, hindari mutasi kedua ketika lunas. | [Issue #2](https://github.com/ratuqurratul33/readme_INVOA/issues/2), [ADR-0001](../modules/data-hpp/docs/adr/0001-invoice-stock-deduction-on-issue.md) |
| Data demo mana yang diterima? | Gunakan profil sintetis Mochi Hipud dan contoh dari migrasi 0001 untuk seluruh alur. | [Database](requirements/database-requirements.md), [FRS](../product-specs/FRS-INVOA-AGENT.md) |
| Kontrak dan sesi apa yang berlaku? | Sepakati satu bentuk respons, versi URL, daftar galat, penerbit JWT dan pemetaan pengguna ke profil. | [API](requirements/api-requirements.md), [keamanan](requirements/security-requirements.md), [integrasi React](requirements/react-api-integration.md) |
| Apa bukti aplikasi siap? | Gunakan hasil pengujian dari satu SHA dan lingkungan preview yang sama. Catat skenario gagal dan PIC perbaikan. | [NFR](../product-specs/NFR-INVOA-AGENT.md), [environment](requirements/environment-requirements.md), [backend](requirements/be-requirements.md) |

## Bukti minimum untuk serah terima

- Raka mencatat SHA, versi migrasi, data awal dan hasil akhir untuk skenario A–C, termasuk percobaan ulang dan koneksi terputus.
- Salma memeriksa tampilan desktop serta ponsel, fokus keyboard, pesan galat, kondisi kosong dan akses panel dari setiap menu.
- Rizkia memeriksa akses tanpa sesi, akses profil berbeda, draf kedaluwarsa dan perlindungan data sebelum menghubungkan layanan AI.
- Ratu mencocokkan hasil dengan requirement terbaru, menandai keputusan yang disepakati dan mencatat persetujuan rilis. Gunakan bukti tanpa kredensial atau data pribadi.

Status penerimaan aplikasi masih terbuka. Tes pustaka dan penggabungan PR belum memverifikasi tiga skenario tersebut dari UI sampai database.
