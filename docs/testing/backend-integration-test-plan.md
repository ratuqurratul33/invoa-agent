# Rencana pengujian integrasi backend v1

Branch test/backend-integration berawal dari feat/backend-agent-integration pada 27b4a07. Pengujian menggabungkan migration Raka sampai 0008 dan mempertahankan adapter Agent lokal. Gateway PR #42 berada di luar cakupan.

## Prasyarat dan batas data

Gunakan PostgreSQL lokal sekali pakai di 127.0.0.1 dengan hak membuat database. TEST_DB harus menunjuk ke database administratif lingkungan uji tersebut. Suite membuat database, schema, tabel dan constraint sementara. Hentikan instance setelah selesai. Jangan arahkan ke Neon, data produksi atau database kerja bersama. Gunakan key RS256 yang dibuat saat tes dan penyedia tiruan. Pastikan dependensi Node setiap paket terpasang sesuai lockfile.

## Urutan dan hasil yang diharapkan

| Tahap | Aksi | Kriteria lulus |
|---|---|---|
| Data | Jalankan tes skema, preflight, migrasi dan seed | Deteksi duplikat, integritas FK dan isolasi bon per supplier |
| Akses | Uji seluruh metode di matrix, issuer salah, sesi kedaluwarsa dan akses dicabut | Health 200, token tidak valid 401, penolakan profil 403, ID asing 404 |
| Kuota | Pisahkan dua sub dan lima kategori HTTP, uji limiter model | Kategori lain tetap bisa dipakai, kelebihan kuota mendapat 429 |
| Katalog | Ubah role bersamaan dengan pembelian, kosongkan kontak, cari bahan, ubah resep | Tidak ada referensi yatim atau kebocoran lintas kedai. Takaran efektif yang membulat ke nol ditolak |
| Persediaan | Gunakan bon manual, OCR baru dan OCR lama, tanggal tidak valid, harga sangat kecil, HPP berversi | Duplikat 409, nilai tidak valid 400, stok dan harga dasar konsisten |
| Penjualan | Terbitkan, bayar, batalkan, jual tunai dan bayar invoice historis | Stok berkurang sekali, kas masuk sekali, invoice historis yang dibayar tidak memotong stok lagi |
| Atomisitas | Paksa insert kwitansi gagal dengan CHECK khusus database uji | Invoice, pembayaran, kas dan stok kembali seperti semula. Key dapat dipakai ulang setelah rollback |
| Konkurensi | Kirim 20 request identik, dua penjualan stok terakhir dan dua pembelian saldo terakhir | Hanya satu mutasi per aksi. Pasangan yang bersaing menghasilkan satu 200 dan satu 409 |
| Laporan | Bandingkan mutasi dengan dashboard, saldo, ekspor, campaign dan pajak | Periode WIB, saldo awal terpisah, CSV aman dan PDF dapat dihasilkan |
| Impor | Unggah, koreksi, konfirmasi, batalkan, uji replay dan kedaluwarsa | Preview tidak menulis transaksi final, data sensitif tetap di server |
| VOA | Simulasikan empat jenis transaksi, batalkan, revisi, ubah saldo manual sambil approve | Persetujuan wajib, STALE_DATA dan PLAN_EXPIRED ditangani, sumber ai terlacak |
| FE | Jalankan integrasi API, typecheck, build dan preview | Respons sesuai kontrak, pesan bon jelas, navigasi dan aset lokal dapat dibuka |

## Perintah dari root repo

Contoh PowerShell dengan TEST_DB sudah disetel untuk instance terisolasi. Periksa exit code setiap perintah. Di Node 22.12 gunakan flag strip-types untuk pengujian TypeScript.

~~~powershell
npm.cmd --prefix modules/data-hpp/scripts test
node --test --test-concurrency=1 modules/data-hpp/scripts/test/*.integration.mjs
cargo check --manifest-path backend/Cargo.toml
cargo test --manifest-path backend/Cargo.toml -- --include-ignored --test-threads=1
cargo clippy --manifest-path backend/Cargo.toml --all-targets -- -D warnings
cargo build --manifest-path backend/Cargo.toml --release
cargo test --manifest-path modules/hpp-calculator/Cargo.toml
cargo test --manifest-path modules/ocr-csv/Cargo.toml --all-features -- --include-ignored --test-threads=1
cargo test --manifest-path modules/agent-security/rust/Cargo.toml --features postgres -- --include-ignored
npm.cmd --prefix modules/agent-security/web run typecheck
node --experimental-strip-types --test modules/agent-security/tests/module.test.mjs modules/agent-security/tests/csv.test.mjs
npm.cmd --prefix modules/frontend-integration run typecheck
npm.cmd --prefix modules/frontend-integration test
npm.cmd --prefix modules/frontend-integration run test:agent
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend run test:preview
~~~

## Pemeriksaan data lama untuk Raka

Jalankan db:preflight sebelum migrasi pada lingkungan yang disetujui. Query tambahan berikut hanya membaca ID resep yang perlu diperiksa. Jangan membulatkan takaran lama ke atas secara otomatis.

~~~sql
SELECT c.profile_id, c.menu_item_id, l.ingredient_id
FROM menu_compositions c
JOIN recipe_components r ON (r.profile_id,r.id)=(c.profile_id,c.recipe_component_id)
JOIN recipe_lines l ON (l.profile_id,l.recipe_component_id)=(r.profile_id,r.id)
GROUP BY c.profile_id,c.menu_item_id,l.ingredient_id
HAVING round(sum(l.qty_base*c.portions_per_menu/r.batch_portions),3)=0;
~~~

Periksa hasil bersama pemilik data sebelum koreksi. Lihat juga [cakupan API](backend-endpoint-coverage.md) dan [hasil aktual](backend-integration-report.md).
