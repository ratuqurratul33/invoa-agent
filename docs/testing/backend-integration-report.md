# Laporan integrasi backend INVOA v1

**Hasil lokal** — 182 tes lulus pada suite di bawah. Commit kode terakhir 662c305 di test/backend-integration. Pengujian memakai PostgreSQL 16 lokal sekali pakai, token RS256 sintetis dan fixture Agent serta OCR. Angka dihitung dari hasil akhir per suite. Pengulangan dan pengecekan rute dalam satu tes tidak dihitung lagi.

## Bukti pengujian

| Suite | Lulus | Cakupan utama |
|---|---:|---|
| Backend Rust | 20/20 | HTTP, database, konkurensi, laporan, Agent dan impor |
| Data Raka statis | 11/11 | Kontrak skema, fixture |
| Data Raka integrasi | 22/22 | Migration, preflight, seed, replay, relasi dan nomor bon |
| Kalkulator HPP | 14/14 | Harga dasar dan perhitungan |
| OCR dan CSV | 29/29 | Parser, draf dan PostgreSQL |
| Keamanan Kia Rust | 23/23 | Verifier, validasi dan PostgreSQL |
| Panel Kia Web | 11/11 | Guard, tool dan pemetaan |
| Integrasi FE | 16/16 | Transport API dan alur FE |
| Kontrak Agent FE | 6/6 | Panel persetujuan |
| React | 29/29 | Payload, retry dan mapping error |
| Preview | 1/1 | Navigasi dan aset hasil build |

Cargo check, Clippy dengan -D warnings, build release backend, pemeriksaan TypeScript, build React dan preview lulus. Suite Rust yang memakai PostgreSQL dijalankan dengan --include-ignored. Hasil lokal ini belum merupakan hasil CI GitHub. Vite memperingatkan anotasi Rollup di Zod dan ukuran JS sekitar 1.228 kB sebelum gzip, sekitar 350 kB setelah gzip.

## Rekonsiliasi satu kedai

Simulasi menyiapkan akun kas awal langsung di database uji, lalu menggunakan router HTTP untuk operasi bisnis. Angka berikut diverifikasi oleh business_flow.

| Indikator | Hasil |
|---|---:|
| Saldo awal | Rp1.000.000 |
| Pembelian 1.000 gram bahan | Rp200.000 |
| Pengeluaran listrik | Rp50.000 |
| Kas setelah invoice tempo diterbitkan | Rp750.000 |
| Pembayaran invoice tempo | Rp300.000 |
| Penjualan tunai | Rp150.000 |
| Penerimaan | Rp450.000 |
| Pengeluaran | Rp250.000 |
| Arus kas bersih | Rp200.000 |
| Saldo akhir | Rp1.200.000 |
| Piutang tersisa | Rp0 |
| Stok tersisa | 700 gram |

Setelah rekonsiliasi, tes terpisah dalam skenario yang sama menghabiskan stok dan kas terakhir dengan dua request bersamaan. Masing-masing pasangan menghasilkan satu keberhasilan dan satu konflik. Tidak terjadi saldo negatif.

## Temuan dan perbaikan yang diuji

- Riwayat Raka dipertahankan melalui commit 2a5b600 dan 77d62b7 dengan integrasi lokal a3199b4. Folder migration identik dengan PR #44. PR #42 tidak dimasukkan.
- Semua 58 kombinasi metode dan rute ada di router. Health memberi 200 dan 57 operasi tanpa sesi memberi 401. Search yang sebelumnya hanya tercantum di matrix kini menggunakan query q dengan pembatas profil.
- Perubahan role menunggu lock mitra dan memeriksa ulang referensi pembelian. Akses dicabut ditolak 403, ID asing 404. Alamat, catatan dan email dapat dikosongkan.
- Batas per kelompok dipisahkan per sub. Tes HTTP dengan kuota kecil memicu 429. Skenario bisnis memakai kapasitas 500 agar tidak mencampur pengujian kuota dengan pengujian transaksi.
- Bon ditolak jika duplikat per supplier dan kedai termasuk lintas input manual dan OCR lama. Diuji juga tanggal kalender salah, batas byte, takaran yang membulat ke nol, harga terlalu kecil dan menu nonaktif.
- Constraint sementara memaksa kegagalan pembuatan kwitansi. Kas, stok, jumlah pembayaran, invoice dan mutasi tidak berubah. Dua puluh percobaan bersamaan dengan key yang sama setelah rollback menghasilkan satu penjualan.
- Perubahan saldo manual sebelum approval Agent membuat draft usang ditolak. Versi, masa berlaku awal, replay dan sumber ai diperiksa. HPP aktif tidak berubah otomatis.

## Batas dan tindak lanjut

| Pemilik | Status | Tindak lanjut |
|---|---|---|
| Ratu dan Raka | Merged / Pending External Integration | PR #44 (migration nomor bon `0008_purchase_receipt_number.sql`) sudah di-merge ke `main`. Jalankan preflight pada lingkungan Neon staging yang disepakati dan periksa data lama dengan query di test plan. Belum ada perbaikan otomatis data historis. |
| Kia dan Ratu | Pending External Integration | Verifikasi Clerk asli, gateway, failover dan latensi model. Provider asli belum terpasang. Uji kuota lintas instance sebelum deployment terdistribusi. |
| Raka dan Ratu | Pending External Integration | Uji OCR eksternal, pemetaan AI CSV dan Neon staging. |
| Salma | Pending External Integration | Uji browser mobile dan desktop dengan sesi nyata, pencarian dan pesan duplikat. Review ukuran bundel. |

Skenario konkurensi menjalankan request lokal yang terkontrol. Belum dilakukan pengukuran throughput produksi atau uji beban berkepanjangan. Lihat [rencana dan perintah](backend-integration-test-plan.md) serta [cakupan per rute](backend-endpoint-coverage.md).
