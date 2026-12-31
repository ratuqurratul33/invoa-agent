# Pemeriksaan preview INVOA

## Kandidat dan batas pengujian

Branch ini melanjutkan PR #26 pada b7cc315. Catat SHA hasil `git rev-parse HEAD` ketika membuat preview. Jangan memakai SHA main sampai perubahan integrasi tergabung.

| Komponen | Hasil saat audit | Langkah sebelum uji tim |
|---|---|---|
| Neon INVOA | Koneksi pooled dan langsung berhasil dalam transaksi READ ONLY. Branch production memiliki 0001 dan profil demo. Migrasi 0002 serta indeks konfirmasi belum ada. | Siapkan staging terpisah. Jangan menjalankan seed atau reset pada production. |
| Rust | Build release lokal berhasil. GET /health memberi 200, GET /api/v1/session memberi 404. DATABASE_URL belum dipakai dan CORS masih permisif. | Tim API perlu memasang rute bisnis, memverifikasi JWT dan membatasi CORS ke origin frontend sebelum uji data. |
| Vercel | CLI belum login saat audit. Proyek, domain, proteksi akses dan variabel dashboard belum terverifikasi. | Hubungkan proyek tim dan gunakan target Preview. Uji akses dari browser baru. |

## Database staging untuk #3

Gunakan branch staging khusus pengujian dengan data sintetis. Pastikan proyek, ID branch dan host koneksi sesuai di Neon. Jika memakai salinan production, tinjau akses dan data yang ikut tersalin sebelum menggunakannya untuk uji tim. Gunakan `DATABASE_URL_UNPOOLED` dari staging untuk migrasi dan `DATABASE_URL` pooled untuk server. Jangan mengirim keduanya ke Vercel frontend. Jalankan dari checkout bersih tanpa .env produksi.

1. Jalankan `npm ci --ignore-scripts`, `npm run db:check` dan cocokkan target yang ditampilkan. Hentikan jika target keliru.
2. Jalankan `npm run db:schema`. Perintah membaca riwayat migrasi dan memeriksa kesiapan indeks konfirmasi. Database kosong belum memiliki schema_migrations. Kegagalan koneksi atau izin perlu ditangani terpisah.
3. Setelah target staging dan cadangan diverifikasi, jalankan `npm run db:migrate`, lalu ulangi `npm run db:schema`. Jika riwayat lengkap tetapi indeks hilang, investigasi perbedaan skema. Jangan menghapus riwayat migrasi.
4. Hanya pada database demo terisolasi, ikuti [panduan seed](../modules/data-hpp/README.md) dan jalankan `npm run db:verify` sebelum transaksi uji. Verifikasi seed membandingkan kondisi awal, sehingga hasilnya tidak cocok untuk memantau saldo aktif.
5. Untuk pemulihan, ikuti [panduan rollback](raka-readiness.md). Migrasi 0002 dapat menahan penulisan. Tidak ada migrasi otomatis pada build Vercel.

## Vercel untuk #10

Pilih root repositori, preset Other, Node 22.x dan gunakan perintah instalasi, build serta output dari [vercel.json](../vercel.json). Frontend mengimpor modul di luar folder frontend. Aktifkan [variabel sistem Vercel](https://vercel.com/docs/environment-variables/system-environment-variables) agar VERCEL_ENV tersedia. Jangan menimpa target platform secara manual.

| Target platform | VITE_APP_ENV | VITE_API_BASE_URL | VITE_CLERK_PUBLISHABLE_KEY |
|---|---|---|---|
| Preview sintetis | demo | kosong | kosong |
| Preview terintegrasi | preview | origin HTTPS API staging | publishable key pk_test_ dari Clerk development |
| Production | production | origin HTTPS API produksi | publishable key pk_live_ |

Simpan nilai sesuai scope di dashboard. Hanya tiga variabel VITE_ tersebut yang diizinkan. Pemeriksaan build memvalidasi bentuk URL dan prefix kunci. Cocokkan domain dan instance Clerk secara terpisah. Jangan mempromosikan artefak demo ke production. Build ulang dengan konfigurasi production setelah #11 dan persetujuan Ratu.

Ulangi build demo lokal dengan PowerShell dari root pada sesi terminal khusus.

```powershell
npm --prefix frontend ci --ignore-scripts
npm --prefix frontend test
$env:VERCEL_ENV = "preview"
$env:VITE_APP_ENV = "demo"
npm --prefix frontend run build:vercel
npm --prefix frontend run preview -- --host 127.0.0.1
```

Periksa /login, /app/dashboard, /app/invoices dan /app/expenses lewat tautan langsung dan refresh. [Rewrite Vite](https://vercel.com/docs/frameworks/frontend/vite) perlu diuji lagi di URL Vercel. /health frontend hanya memeriksa tampilan React. Uji /health backend secara terpisah. Pada preview API, periksa CORS, login Clerk, profil, pembelian, stok, simulasi HPP, pembayaran dan kwitansi. Periksa log tanpa menyalin token atau data transaksi.

Catat SHA, URL frontend dan backend, target database tanpa kredensial, hasil uji desktop dan ponsel, serta keputusan Ratu di #10. Jika gagal, hentikan promosi dan kembalikan aplikasi ke build stabil yang kompatibel dengan skema.
