# RAB RewangOS 2027

Aplikasi dashboard untuk menyusun Rencana Anggaran Biaya (RAB) RewangOS periode Januari–Desember 2027.

**Database produksi: Supabase PostgreSQL.** API server menggunakan Supabase REST dari sisi server; kredensial service role tidak pernah dikirim ke browser. SQLite lokal dan fallback database in-memory sudah tidak digunakan oleh runtime aplikasi.

## Menyiapkan Supabase

1. Buat project di [Supabase](https://supabase.com/dashboard).
2. Buka **SQL Editor** pada project tersebut.
3. Jalankan seluruh isi `supabase/migrations/0001_initial_schema.sql`.
4. Buka **Project Settings → API** dan salin Project URL serta secret/service-role key.
5. Tambahkan environment variables berikut di Vercel dan environment lokal:

| Variable | Keterangan |
|---|---|
| `SUPABASE_URL` | Project URL, format `https://<project-ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret/service-role key, server-side only |
| `ADMIN_PASSCODE` | Passcode admin yang kuat |
| `SESSION_SECRET` | Secret acak stabil untuk menandatangani sesi |

Jangan pernah menaruh `SUPABASE_SERVICE_ROLE_KEY` dalam variable berawalan `VITE_`, kode frontend, commit, atau screenshot. RLS aktif pada tabel dan tidak ada policy untuk akses anon/authenticated. Server memakai service-role key untuk operasi database.

6. Di Vercel, set variable untuk **Production**, **Preview**, dan **Development** sesuai kebutuhan.
7. Redeploy setelah migration dan environment variables siap.

Saat aplikasi pertama kali terhubung, API akan menginisialisasi baseline RAB 24 item secara idempotent. Perubahan selanjutnya disimpan ke Supabase PostgreSQL dan bertahan melewati cold starts serta deployment Vercel.

## Lokal

Gunakan Node.js 22 dan install dependensi dengan `npm install` atau `bun install`. Salin `.env.example` menjadi `.env`, isi kredensial Supabase, lalu jalankan `npm run dev`. Jalankan `npm run build` untuk build produksi.

## Fitur yang tersedia

- Ringkasan subtotal inti aktif, PPN, contingency, TOTAL RAB INTI, total opsional aktif, dan total inti + opsional aktif.
- Mengaktifkan / menonaktifkan item, mengedit volume & harga satuan, dan mengubah PPN per item.
- Memilih provider hosting dan override harga manual.
- Mengubah pengaturan PPN, contingency, dan kurs.
- Filter kategori / kelompok, pencarian, tambah & hapus item.
- Export CSV & JSON, dan reset ke baseline.
- API server dengan passcode admin dan bearer session.

## Baseline

| Ukuran | Nilai |
|---|---:|
| Subtotal inti aktif | Rp78.832.780 |
| PPN | Rp1.089 |
| Contingency | Rp7.883.387 |
| **TOTAL RAB INTI** | **Rp86.717.256** |
| Item aktif / nonaktif | 17 / 7 |
| Total opsional aktif | Rp0 |

## Catatan migrasi

Deployment Vercel sebelumnya menggunakan SQLite dengan fallback in-memory. Data yang tersimpan hanya pada instance serverless yang hangat tidak dapat dipulihkan secara andal. Migrasi ini memulai penyimpanan persisten Supabase dari baseline 24 item; perubahan lama yang tidak pernah tersimpan ke database persisten tidak bisa direkonstruksi otomatis.

Schema tahap ini mempertahankan satu dokumen RAB aktif agar tidak mengubah kontrak UI saat ini. Fondasi multi-dokumen tetap menjadi tahap implementasi berikutnya sesuai blueprint RewangOS 2.0.
