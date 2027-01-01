# INVOA HPP Calculator (Modul Raka, Issue #6)

Crate Rust deterministik (`invoa-hpp-calculator`, edition `2024`) untuk normalisasi satuan, perhitungan biaya batch, HPP per porsi, food cost, margin kotor, dampak diskon campaign, dan simulasi harga tanpa mengubah harga dasar HPP aktif (`BR-08`, `BR-09`, `BR-10`, `BR-11`).

## Struktur Modul

- `src/error.rs`: `ErrorCode` (`SCREAMING_SNAKE_CASE`) dan `CalculationError`.
- `src/units.rs`: `BaseUnit`, `Unit`, `QTY_SCALE`, `PRICE_SCALE`, konversi satuan, dan kalkulasi harga per unit dasar fixed-point `i128`.
- `src/models.rs`: kontrak struct input/output (`MenuHppRequest`, `MenuHppReport`, `SimulateHppToolInput` kompatibel PR `#17`).
- `src/hpp.rs`: engine `calculate_menu_hpp` dan `apply_tool_input`.
- `tests/acceptance_mochi_hipud.rs`: uji penerimaan end-to-end memakai skenario Mochi Hipud.
- `contracts/hpp-calculator-contract.md`: spesifikasi JSON, aturan pembulatan, kode error, dan hitungan manual pembanding.
- `.github/workflows/ci.yml`: template workflow CI (disimpan di folder modul, selaras konvensi PR `#17`).

## Menjalankan Uji Lokal / Docker

```powershell
# Lokal (jika toolchain Rust tidak diblokir OS)
cd modules/hpp-calculator
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test

# Via Docker Linux (direkomendasikan pada Windows dengan Smart App Control)
docker run --rm -v "${PWD}/modules/hpp-calculator:/work" -v invoa-cargo-registry:/usr/local/cargo/registry -v invoa-hpp-target:/tmp/target -e CARGO_TARGET_DIR=/tmp/target -w /work rust:latest sh -c "rustup component add rustfmt clippy && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test"
```

## Serah Terima Tim

- **Ke Ratu (`ratuqurratul33`):** panggil `invoa_hpp_calculator::calculate_menu_hpp` dari endpoint backend Rust (mis. usulan route `/api/menus/:id/hpp` dan `/api/agent/drafts`).
- **Ke Rizkia (`luminariadev`):** gunakan `apply_tool_input` untuk meneruskan argumen tool `simulate_hpp_food_cost` dari `modules/agent-security/contracts/tools.json`.
- **Ke Salma:** rujuk `contracts/hpp-calculator-contract.md` untuk membedakan `active`, `simulated`, dan `discounted_active` pada halaman Menu & HPP.

## Persetujuan harga v1 dan contoh batas

Untuk `POST /api/v1/menus/{id}/hpp-approval`, server memverifikasi profil dari sesi dan relasi bahan ke menu. Migrasi 0005 memisahkan versi harga yang ditinjau dari nomor urut histori persetujuan.

- `approval_type=base_price` memakai `ingredients.price_version` sebagai `expected_version`. Trigger menaikkan versi saat harga beli terakhir, harga dasar atau satuan dasar berubah. Pembelian hanya memperbarui harga beli terakhir. Untuk persetujuan, perbarui harga dasar dari harga beli tersimpan, tambah `base_price_version` dan catat riwayat dalam satu transaksi. Semua menu yang memakai bahan tersebut membaca harga dasar yang sama.
- `approval_type=selling_price` memakai `menu_items.price_version`. Trigger menaikkan versi saat harga jual berubah. Invoice lama tetap membaca harga dari baris invoice.
- Batasi UPDATE dengan profil, ID serta versi yang ditinjau. Untuk objek berizin yang versinya berubah, kembalikan `STALE_DATA` tanpa mutasi. Ambil versi baru melalui RETURNING. Jangan menulis `price_version` secara manual. Versi awal harga bahan bernilai 1 setelah migrasi. Muat ulang pratinjau lama sebelum persetujuan.

Untuk 1 g per porsi tanpa biaya tambahan, gunakan target food cost 40%.

| Harga per gram | HPP per porsi | Harga minimum | Rekomendasi |
|---|---:|---:|---:|
| Rp1.000,4999 | Rp1.000 | Rp2.500 | Rp2.500 |
| Rp1.000,5000 | Rp1.001 | Rp2.503 | Rp3.000 |

Pada baris kedua, Rp1.001 dibagi 40% menghasilkan Rp2.502,50. Harga minimum dibulatkan ke atas ke rupiah utuh. Hanya rekomendasi komersial yang dibulatkan ke atas ke kelipatan Rp500. Contoh diuji di `tests/acceptance_mochi_hipud.rs` dan pengujian versi lintas menu di `../data-hpp/scripts/test/ingredient.integration.mjs`.
