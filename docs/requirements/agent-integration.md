# VOA v1 — integrasi backend dan persetujuan

## Batas implementasi

Ratu menangani adapter Axum, otorisasi, validasi, pratinjau dan eksekusi transaksi. Kia memasang model di balik `AgentProvider`, menangani prompt, resolusi maksud dan review keamanan. Salma menguji panel dengan kontrak ini. Raka memeriksa relasi dan asal transaksi.

Router saat ini memasang `Offline`. Tanpa adapter model, prompt valid menerima HTTP 503 `AI_UNAVAILABLE`. Mengisi API key saja belum mengaktifkan model. Fixture hanya dikompilasi untuk tes. Tidak ada fallback yang menghasilkan transaksi palsu. Integrasi ini menerima hasil akhir berupa satu panggilan tool, bukan loop pencarian model. Pemetaan CSV dan ekstraksi OCR tetap pada jalur impor.

## Kontrak HTTP

Semua rute menggunakan POST di bawah `/api/agent/drafts`, Bearer Clerk RS256 dan satu `Idempotency-Key`. Contoh respons lengkap ada di [API requirements](api-requirements.md#contoh-draft-agent). Respons sukses memakai envelope INVOA. Kolom terakhir menunjukkan isi `data`.

| Akhiran | Body | Hasil |
|---|---|---|
| — | `{"prompt":"Beli gula...","source":"AI"}` | `{kind:"draft",draft}` atau `{kind:"clarify",question,candidates}` |
| `/{id}/revise` | `{"expected_version":1,"patch":{"quantity":2,"amount_rp":25000}}` | Draft lengkap versi berikutnya |
| `/{id}/approve` | `{"expected_version":2}` | `{draft,transaction_id}` dengan status approved |
| `/{id}/cancel` | `{"expected_version":2}` | `{id,version,status:"cancelled"}` |

- Satu key per aksi. Retry identik mengembalikan hasil yang sama dengan request ID baru. Key yang sama dengan isi berbeda menghasilkan 409 DUPLICATE_REQUEST. FE menyimpan satu aksi yang belum pasti hasilnya di memori panel. Sesudah reload, periksa transaksi terlebih dahulu.
- JWT dan kepemilikan profil diverifikasi server sebelum replay. Akses profil ditolak menghasilkan 403 FORBIDDEN. ID draft tidak ada atau di luar profil menghasilkan 404 NOT_FOUND.
- Batas pemanggilan model per proses memakai sliding window per sub Clerk. `AGENT_REQUESTS_PER_MINUTE` default 10. Kelebihan menghasilkan 429 RATE_LIMITED. Retry hasil tersimpan dan aksi tanpa model tidak menghabiskan kuota. Timeout model 10 detik. Saat ini proses menunggu model berada dalam transaksi yang mengunci profil. Evaluasi latensi dan pindahkan inferensi ke luar lock sebelum mengaktifkan provider jaringan.
- Guard Kia memeriksa prompt sebelum diteruskan. Input sensitif yang terdeteksi ditolak. Jangan mencatat prompt, JWT atau respons mentah provider. Hanya hash body masuk ke fungsi claim. Draft dan replay memuat data transaksi terstruktur.
- Kia harus mengembalikan `clarify` untuk nama ambigu, nilai atau identitas yang tidak pasti. Kandidat hanya boleh berasal dari profil aktif. Jangan menebak supplier opsional. Akun kas harus berupa ID untuk transaksi kas. Jatuh tempo wajib untuk invoice. Tanpa akun atau jatuh tempo yang diperlukan, server meminta klarifikasi.
- Masa berlaku 15 menit sejak dibuat. Revisi memvalidasi patch dan menghitung ulang dampak, menaikkan versi tanpa mengubah expires_at. Adapter ini diperlukan karena metode revise bawaan menghitung ulang masa berlaku. Draft kedaluwarsa menghasilkan 409 PLAN_EXPIRED. Konflik versi, status dan perubahan data yang relevan menghasilkan 409 STALE_DATA. Tampilkan ulang pratinjau dan minta persetujuan baru.
- Persetujuan memvalidasi kembali data dan menjalankan service pada koneksi yang sama dengan perubahan status, audit dan replay. Kegagalan membatalkan seluruh transaksi. Pembatalan draft tidak membatalkan transaksi yang sudah disetujui.

## Eksekusi dan asal transaksi

| Tool | Efek setelah persetujuan |
|---|---|
| prepare_purchase_draft | Bahan masuk, kas keluar, harga beli tercatat. Konversi kg ke g dan l ke ml. Harga dasar HPP tetap memerlukan approval terpisah. |
| prepare_expense_draft | Catat pengeluaran dan kurangi saldo sekali. |
| prepare_invoice_draft | Terbitkan invoice unpaid, kurangi stok sekali tanpa pembayaran. |
| prepare_cash_sale_draft | Terbitkan invoice paid, kurangi stok, pembayaran tunai, kas masuk dan kwitansi. |

Harga menu, versi dan pajak dibaca server. Diskon per item mengikuti tool Kia. Nilai invoice berasal dari kalkulasi item dan pajak. Perubahan nominal langsung untuk invoice ditolak. Tool saat ini tidak membawa campaign_id. Catatan opsional ada di pratinjau, penyimpanan di tabel bisnis mengikuti field service masing-masing.

Backend menetapkan `source_channel = 'ai'` untuk purchases, ingredient_price_histories, expenses, invoices, cash_movements dan audit_logs. Stock_movements menggunakan source_type dan source_id. Payments memakai invoice_id dan receipts memakai payment_id. Tidak ada migration baru.

## Checklist review

- Kia menguji model dengan input ambigu, perlindungan PII, penolakan tool di luar kontrak, timeout, dan isolasi dua kedai. Verifikasi bahwa provider mendapatkan ID terotorisasi sebelum mengaktifkannya.
- Raka memeriksa konsistensi saldo, stok dan join transaksi dengan audit. Uji konkurensi di staging sebelum rilis.
- Salma menguji klarifikasi, revisi, expired, retry jaringan dan refresh sesudah approval di panel mobile.
- Ratu menjalankan `cargo test -- --include-ignored` dari backend dengan TEST_DB PostgreSQL lokal sekali pakai, lalu Clippy dan release build. Jangan gunakan Neon produksi untuk suite ini.
