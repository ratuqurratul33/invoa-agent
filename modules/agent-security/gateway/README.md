# Gateway AI tim INVOA

Alur tim memakai satu backend Rust tepercaya dengan Clerk asli. Browser hanya
mengakses backend. Worker menerima permintaan dari pemegang kunci layanan,
bukan dari browser. Jangan bagikan kunci ini kepada penguji atau memasukkannya
ke VITE_*, Git, log, atau konfigurasi frontend. Asal repo tidak membuktikan
identitas pemanggil. Pihak yang menguasai backend atau deployment Worker
juga bisa mengakses layanan, sehingga batasi akses pengelola.

## Lokal

- Biarkan backend pribadi memakai 9Router loopback dan model frontier.
  Worker tidak terhubung ke 9Router. Jangan publikasikan server demo lokal.
- Gunakan Node 24 dan jalankan npm ci, npm test, lalu
  npx wrangler deploy --dry-run di folder ini. Uji standar memakai Miniflare
  dan provider tiruan, tanpa biaya API.
- Untuk uji resmi opsional, simpan OPENAI_API_KEY di .dev.vars yang diabaikan
  Git. Jalankan di PowerShell dengan $env:LIVE_OPENAI="1" lalu npm test.
  Satu permintaan sintetis dapat dikenai biaya. Hapus variabel setelah selesai.
- Untuk pengujian langsung via npm run dev, isi juga GATEWAY_KEY acak
  (minimal 32 karakter) di .dev.vars dan aktifkan sementara dengan
  npm run dev -- --var ENABLED:true. Gunakan backend uji terpisah dengan
  base URL http://127.0.0.1:8787/v1. Jangan ganti backend pribadi.

## Konfigurasi tim saat siap dipublikasikan

1. Siapkan project API OpenAI dengan anggaran dan notifikasi. Gunakan kunci
   khusus project. Periksa ketersediaan gpt-5.4-mini di akun tersebut.
2. Deploy Worker lewat akun tim dengan ENABLED tetap false untuk membuat
   Durable Object. Masukkan rahasia melalui prompt wrangler secret put
   OPENAI_API_KEY dan wrangler secret put GATEWAY_KEY.
3. Atur environment backend tim sesuai backend/.env.example. Gunakan
   AGENT_LLM_MODEL=invoa-team, AGENT_LLM_BASE_URL=https://HOST-WORKER/v1,
   AGENT_LLM_API_KEY sama dengan GATEWAY_KEY dan AGENT_TEAM_CLERK_IDS
   berisi sub Clerk penguji dipisah koma. Restart backend setelah perubahan.
   Daftar kosong menolak semua permintaan chat tim. Gunakan Clerk asli,
   bukan launcher demo. Approval tetap mengikuti otorisasi profil di Rust.
4. Aktifkan ENABLED=true dan deploy setelah uji staging. Untuk menghentikan
   akses provider, set false lalu deploy kembali. Fallback lokal Rust masih
   dapat bekerja. Rotasi kedua kunci bila dicurigai bocor.

Batas global per Worker adalah 10 permintaan per menit dan 100 per hari UTC
secara bawaan, termasuk kegagalan upstream. Maksimum 32 KiB per input dan
512 token keluaran per panggilan. Batas jumlah panggilan bukan jaminan biaya.
Worker hanya meneruskan pesan dan pasangan tool yang dikenali ke endpoint
OpenAI tetap dengan store=false. Rust menyamarkan data sebelum pengiriman,
memeriksa tool dan meminta konfirmasi. Hindari data pribadi di teks bebas.
