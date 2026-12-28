# Dokumentasi INVOA Agent

Untuk sinkronisasi tim, mulai dari [serah terima teknis Raka](technical-handover-raka.md). Acuan implementasi adalah [commit 4143661](https://github.com/ratuqurratul33/readme_INVOA/commit/4143661) setelah penggabungan lima modul. Aplikasi utama masih dalam tahap integrasi.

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
