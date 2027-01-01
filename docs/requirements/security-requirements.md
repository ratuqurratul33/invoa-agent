# Security Requirements

## Authentication

- Authentication menggunakan Clerk-compatible JWT RS256.
- Verifier wajib memeriksa `iss`, `sub`, `exp`, `nbf`, `azp`, dan `sid`.
- Token dengan status `sts = pending` harus ditolak.
- `sub` harus dipetakan ke user internal dan `sid` ke sesi yang valid.
- Clerk mengelola session dan refresh token. Backend Rust tidak menyimpan atau merotasi refresh token.
- Password tidak pernah disimpan dalam bentuk plaintext.
- Public key dan issuer JWT hanya dikonfigurasi di environment backend.
- Endpoint yang dilindungi menolak token kosong, invalid, expired, atau token dari profile lain.

## Authorization

- Setiap request bisnis dibatasi berdasarkan `profile_id`.
- Role dan permission diperiksa di backend, bukan hanya disembunyikan di React.
- Frontend boleh menyembunyikan tombol yang tidak diizinkan, tetapi backend tetap menjadi sumber keputusan.
- Audit log hanya dapat dibaca oleh role yang memiliki permission audit.

## Input dan file

- Semua request divalidasi di backend.
- Upload OCR/CSV dibatasi tipe, ukuran, dan jumlah baris.
- Nama file tidak boleh digunakan langsung sebagai path server.
- CSV harus divalidasi terhadap schema sebelum preview atau import.
- Output OCR/AI dianggap tidak tepercaya sampai disetujui pengguna.

## Mutasi finansial

- Operasi pembayaran, pembelian, dan approval tidak boleh diproses dua kali.
- Gunakan `Idempotency-Key`, unique constraint, dan transaction.
- Nilai uang dihitung ulang di backend; frontend hanya mengirim input.
- Approval draft memakai versi data untuk mencegah overwrite data lama.

## Data dan logging

- Jangan menulis JWT, password, connection string, atau data sensitif ke log.
- Error yang dikirim ke pengguna tidak boleh membocorkan query atau stack trace.
- Audit log bersifat append-only untuk aktivitas penting.
- CORS hanya dibuka untuk origin yang disetujui pada environment terkait.

## Identitas dan replay v1

Setelah verifikasi Clerk, cari user lewat `clerk_user_id = sub`, jangan gunakan email sebagai kunci akun. Server menentukan profil dari relasi yang sah dan memeriksa izin sebelum menampilkan data atau hasil replay. Jangan terima password Clerk atau percaya `profile_id` dari body. Uji isolasi profil, perubahan email, klik serentak dan retry sesuai [API](api-requirements.md). Alur penyediaan akun pertama dan jumlah usaha per akun masih terbuka.

