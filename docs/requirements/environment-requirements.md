# Environment Requirements

## Backend

File contoh: `backend/.env.example`

| Variable | Wajib | Lokasi | Keterangan |
|---|---:|---|---|
| `SERVER_PORT` | Ya | Backend | Default `8080` |
| `DATABASE_URL` | Ya | Backend | Connection string Neon PostgreSQL |
| `CLERK_ISSUER` | Ya | Backend | Issuer Clerk yang dipercaya untuk JWT RS256 |
| `CLERK_JWT_KEY` | Ya | Backend | Public key/JWKS configuration untuk verifikasi JWT Clerk |
| `CORS_ALLOWED_ORIGINS` | Ya | Backend | Origin frontend yang diizinkan |
| `RUST_LOG` | Tidak | Backend | Level logging |

## Frontend

File contoh: `frontend/.env.example`

| Variable | Wajib | Aman di browser | Keterangan |
|---|---:|---:|---|
| `VITE_API_BASE_URL` | Ya | Ya | URL publik API Axum |
| `VITE_APP_ENV` | Tidak | Ya | Nama environment tampilan |

## Aturan

- `.env` tidak boleh di-commit.
- `.env.example` hanya berisi nama variable dan nilai contoh non-rahasia.
- `CLERK_JWT_KEY`, database credential, dan API key AI tidak boleh memakai prefix `VITE_`.
- Development, preview, dan production memiliki environment terpisah.
- Neon branch/database untuk development tidak boleh menggunakan credential production.
- Secret production disimpan di secret manager atau pengaturan deployment.
- Perubahan nama environment variable harus diperbarui di README dan dokumentasi ini.

