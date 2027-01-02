# Frontend Requirements

## Setup awal

Frontend menggunakan React + Vite. Entry point berada di `frontend/src/main.jsx`, aplikasi utama di `frontend/src/App.jsx`, dan konfigurasi environment di `frontend/.env.example`.

Struktur awal: `components/`, `layouts/`, `pages/`, `routes/`, `services/`, `hooks/`, `stores/`, `types/`, `utils/`, dan `assets/`.

## Arsitektur shell

- Mobile menggunakan floating bottom navigation 5 slot: Home, Invoice, VOA, HPP, dan Lainnya.
- Desktop menggunakan sidebar 248px yang dapat collapse menjadi 72px, topbar 64px, dan drawer VOA opsional 400px.
- Mobile dan desktop menggunakan API yang sama; perbedaannya hanya layout dan cara menampilkan komponen.

## Delapan menu utama

1. Dashboard
2. Invoice & Kwitansi
3. Menu & HPP
4. Bahan & Stok
5. Pengeluaran
6. Kas & Laporan
7. Campaign & Diskon
8. Mitra

`Mitra` pada frontend berarti customer/pelanggan. `Supplier` bukan nama lain Mitra; Supplier adalah tempat atau organisasi sumber pembelian/pengeluaran.

## Routing dan health check

Routing dasar menggunakan React Router. Halaman `/` adalah halaman awal dan `/health` memastikan aplikasi React dapat dijalankan.

## Integrasi API

Base URL backend dibaca dari `VITE_API_BASE_URL`. Frontend hanya berkomunikasi dengan backend melalui API, bukan langsung ke database. Setiap fitur wajib menangani loading, success, empty state, dan error state.

- Endpoint bisnis mengikuti `/api/v1`; endpoint Agent mengikuti pengecualian `/api/agent/drafts`.
- Frontend menggunakan Clerk session/token dan tidak memanggil endpoint refresh token backend.
- Halaman Mitra menggunakan data customer; halaman Pengeluaran menggunakan data supplier.

## Cara menjalankan

```bash
cd frontend
npm install
npm run dev
```

## Aksi v1 untuk Salma

Tampilkan aksi berbeda untuk draft, penerbitan dan penjualan tunai sesuai [API](api-requirements.md). Sembunyikan pembatalan untuk invoice lunas. Tampilkan dampak harga dasar pada semua menu terkait sebelum persetujuan. Pisahkan tombol Setujui Dasar Baru dan Setujui Harga Jual Baru. Tampilkan angka dari backend tanpa pembulatan ulang. Sediakan tambah, edit dan nonaktifkan menu serta edit resep.

## Invoice dan kwitansi v1

Bedakan Simpan Draft, Terbitkan, Tandai Diserahkan dan Transaksi Langsung Lunas. Jangan kirim draft ke endpoint penerbitan. Tampilkan harga terbaru untuk dikonfirmasi jika STALE_DATA. Lihat [aturan invoice v1](api-requirements.md#aturan-invoice-v1).
