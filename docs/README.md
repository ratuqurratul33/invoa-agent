# Dokumentasi INVOA Agent

Mulai dari [serah terima teknis Raka](technical-handover-raka.md) untuk memahami alur transaksi dan kontrak antarmodul. Buka [pemeriksaan rilis](raka-readiness.md) untuk melihat hasil yang perlu diuji, langkah pemulihan dan pekerjaan yang masih menunggu integrasi. Pengujian lokal memakai data sintetis Mochi Hipud.

`product-specs/` adalah sumber aturan produk. `docs/requirements/` adalah sumber kontrak teknis. Dokumentasi di `modules/*/README.md` hanya menjelaskan implementasi modul dan tidak menggantikan kedua sumber tersebut.

| Dokumen | Gunakan untuk |
|---|---|
| [Lampiran PRD dan kriteria penerimaan](prd-alignment.md) | Menyamakan skenario demo, batas fitur dan keputusan terbuka |
| [Kamus data PostgreSQL](data-dictionary.md) | Memeriksa 28 tabel, 271 kolom, tipe data dan 54 foreign key |
| [Diagram DFD dan ERD](diagrams/README.md) | Mengunduh sumber Draw.io atau melihat PNG hitam putih |
| [Dokumen produk tim](../product-specs/) | Meninjau PRD, SRS, FRS, NFR dan Kanban |
| [Requirement per bidang](requirements/) | Menyelaraskan target API, database, frontend, backend, keamanan dan environment |

## Aliran data yang dituju

![DFD enam proses bisnis](diagrams/dfd-business.png)

Diagram ini menggambarkan sasaran produk. Untuk memeriksa fungsi yang sudah terpasang, baca [posisi implementasi](technical-handover-raka.md#1-posisi-implementasi). Jika spesifikasi dan kode berbeda, catat keputusan tim sebelum memperbarui dokumen utama dan tes terkait.
