# Serah terima database demo dan HPP

Untuk Salma dan Ratu · [#3](https://github.com/ratuqurratul33/invoa-agent/issues/3) · [#6](https://github.com/ratuqurratul33/invoa-agent/issues/6)

Gunakan **Mochi Hipud** sesuai [seed](../modules/data-hpp/seed/0001_mochi_hipud_seed.sql) dan [data pembanding](../modules/data-hpp/contracts/comparison-dataset.json). Nama Kedai Kopi Senja di uraian awal #3 belum diselaraskan. Jangan mencampur angka dari contoh SRS lain.

## Salma · konfigurasi dan pemeriksaan #3

| Lingkungan | Variabel | Penggunaan |
|---|---|---|
| Vercel Preview demo | `VITE_APP_ENV=demo` | Kosongkan `VITE_API_BASE_URL` dan `VITE_CLERK_PUBLISHABLE_KEY`. Mode ini hanya menguji tampilan. |
| Vercel Preview API | `VITE_APP_ENV=preview`, `VITE_API_BASE_URL`, `VITE_CLERK_PUBLISHABLE_KEY` | Origin HTTPS staging tanpa path dan publishable key Clerk uji. |
| Backend | `SERVER_PORT`, `DATABASE_URL`, `CLERK_ISSUER`, `CLERK_JWT_KEY`, `CORS_ALLOWED_ORIGINS`, `RUST_LOG` | URL pooled dan konfigurasi server. [PR #35](https://github.com/ratuqurratul33/invoa-agent/pull/35) juga memakai `DATABASE_MAX_CONNECTIONS` dan mengharuskan `APP_ORIGIN` terdaftar di CORS saat Clerk aktif. |
| Terminal pengelola database | `DATABASE_URL_UNPOOLED`, `DEMO_PROFILE_ID=profile_mochi_hipud_demo` | Koneksi langsung ke database demo khusus. `DATABASE_URL_DIRECT` adalah alias cadangan. |

Simpan kredensial di lingkungan server. Jangan unggah berkas env ke GitHub atau grup. Lihat [pengaturan Vercel](deployment-preview.md) dan [contoh variabel database](../modules/data-hpp/.env.example).

Dari root repo, gunakan terminal bersih dengan Node.js 22 dan koneksi langsung ke database demo terisolasi. Periksa variabel shell serta berkas env di root dan `modules/data-hpp` agar tidak ada target produksi. Untuk setiap langkah, berhenti bila perintah gagal.

1. Jalankan `npm ci --ignore-scripts`, lalu `npm run db:check`. Cocokkan host, port, nama database dan branch dengan target demo di Neon. Respons HTTP `/health` saja tidak membuktikan koneksi database.
2. Pada database yang sudah berisi data, jalankan `npm run db:preflight` (read-only) untuk memastikan tidak ada duplikat nama bahan/menu, duplikat nomor bon pemasok, atau nomor bon tanpa pemasok sebelum menerapkan migrasi `0007` sampai `0009`. Keluaran preflight hanya menampilkan jumlah per tabel tanpa ID profil atau nilai bisnis.
3. Pada target demo kosong yang telah dikonfirmasi (atau setelah preflight bersih), jalankan `npm run db:migrate`, lalu `npm run db:schema`. Cabang ini memuat migrasi 0001–0009. Perintah migrasi menerapkan seluruh versi tertunda.
4. Jalankan `npm run db:seed`, lalu `npm run db:verify`. Cek saldo awal Rp1.000.000, gula 5.000 g seharga Rp15/g, tepung 3.000 g seharga Rp22/g dan 100 kotak seharga Rp1.500/pcs.
5. **Hanya untuk mengulang demo**, pastikan cadangan bisa dipulihkan. Periksa ulang `db:check`. Jalankan `npm run db:reset -- --confirm-reset "HOST:PORT/DATABASE"` dengan target persis dari hasil pemeriksaan. Reset menghapus data profil demo. Ulangi langkah 4 sebelum menguji kembali. Jangan seed atau reset production.

## Ratu dan Salma · hasil yang harus sama di API, UI dan panel agen #6

Gunakan `menu_mochi_original` pada profil demo. Buka [kontrak Rust](../modules/hpp-calculator/contracts/hpp-calculator-contract.md) bagian 3 untuk input simulasi dan bagian 4 untuk contoh JSON lengkap. [Adapter React](../frontend/src/data/hpp.ts) membaca laporan dari `data` pada `GET /api/v1/menus/menu_mochi_original`. Ini target integrasi. Tes lokal dengan fixture belum membuktikan endpoint aktif.

Resep menghasilkan 10 porsi dari 1.000 g gula dan 1.500 g tepung. Harga jual Rp20.000 per porsi. Bagi biaya batch dengan 10, lalu tambahkan satu kemasan Rp1.500 per porsi.

| Hasil | Gula per g | Batch | HPP per porsi | Food cost | Margin kotor |
|---|---:|---:|---:|---:|---:|
| Aktif | Rp15 | Rp48.000 | Rp6.300 | 31,5% | 68,5% |
| Simulasi | Rp17,50 | Rp50.500 | Rp6.550 | 32,75% | 67,25% |

Petikan respons untuk membandingkan kedua hasil sebelum diskon.

```json
{
  "menu_id": "menu_mochi_original",
  "active": { "hpp_per_portion_rp": 6300, "food_cost_pct": 31.5, "gross_margin_pct": 68.5 },
  "simulated": { "hpp_per_portion_rp": 6550, "food_cost_pct": 32.75, "gross_margin_pct": 67.25 },
  "requires_separate_hpp_approval": true
}
```

- Simulasi tidak mengubah saldo, stok atau HPP aktif. Setelah **pembelian** gula 10 kg senilai Rp175.000 dikonfirmasi sekali, saldo menjadi Rp825.000 dan stok gula 15.000 g. HPP aktif tetap Rp6.300 sampai persetujuan harga dasar terpisah.
- Target food cost 35% pada simulasi menghasilkan harga minimum Rp18.715 dan rekomendasi Rp19.000 setelah pembulatan ke atas per Rp500. Diskon Rp2.000 pada harga jual aktif menghasilkan harga Rp18.000 dan food cost 35%.
- Dari root, jalankan `cargo test --locked --manifest-path modules/hpp-calculator/Cargo.toml`. Untuk memeriksa adapter, jalankan `npm --prefix frontend ci --ignore-scripts` lalu `npm --prefix frontend test`.

Salma bisa mengonfirmasi penerimaan panduan di #3. Untuk #6, Ratu dan Salma bisa mencatat hasil perbandingan atau selisih di issue dengan SHA dan mode pengujian. Pisahkan hasil fixture dari hasil uji API nyata.
