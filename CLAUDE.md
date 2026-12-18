# KPI Pulse — Panduan untuk Claude Code

Aplikasi evaluasi KPI triwulanan untuk **PT Adhilintas Reinsurance Brokers**, dengan akses berjenjang (HR Master, Direktur, Atasan Divisi, Karyawan), tabel bukti Placement 14 kolom, pool "Renewal Tahun Sebelumnya", serta export Excel & PDF.

## Stack

- **Frontend:** React 19 + Vite 8 + Tailwind CSS 4 + TypeScript (`src/`)
- **Backend:** Express — seluruh logika di `server/authStore.ts`, route di `server.ts`
- **Hosting:** Vercel (Serverless Function `api/index.ts` membungkus Express)
- **Package manager:** **Bun** (lihat `bun.lock`). Vercel juga memakai Bun.

## Perintah

Gunakan **Bun** untuk memasang dependensi (resolusi peer-dependency npm bisa gagal):

```bash
bun install          # pasang dependensi
npm run dev          # jalankan dev server di http://localhost:3000 (tsx server.ts)
npm run build        # build produksi -> dist/
npm run lint         # type-check (tsc --noEmit)
npm run test         # unit test (node:test via tsx)
```

> `dev`/`start`/`build`/`lint`/`test` dijalankan lewat `npm run` (atau `bun run`); perintahnya terdefinisi di `package.json`.

## Peta data (penting)

Sumber kebenaran adalah **Express `authStore`**, diakses frontend lewat `src/services/apiClient.ts`. Penyimpanan permanen di **Supabase (Postgres)** — lihat `server/supabaseBackend.ts` dan skema di `supabase/schema.sql`. Setiap entitas punya satu tabel (satu baris per objek) dengan kolom mirror + kolom `data jsonb` (sumber rekonstruksi). authStore memuat seluruh snapshot saat cold-start dan menulis-ulang (write-through) saat ada perubahan.

- Di **serverless (Vercel)**: penyimpanan **hanya** Supabase. Tidak ada fallback `/tmp` (sengaja dibuang karena ephemeral).
- Di **dev lokal**: tanpa env Supabase, state di-cache ke `.data/` (file JSON) seperti biasa.
- Saat store Supabase masih kosong, di-seed otomatis dengan kerangka KPI + 15 karyawan + akun login (tanpa data draft). Bila store sudah ada tapi belum punya penilaian, migrasi otomatis mengisi kerangka penilaian kosong (draft) agar panel atasan & karyawan terisi.

Catatan: jalur **Firebase/Firestore** lama (mirror HR + login Google) sudah **dihapus total** — Supabase adalah satu-satunya sumber kebenaran.

## Environment variables (Vercel)

- `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` — **wajib untuk produksi** agar data permanen (biasanya di-inject otomatis oleh integrasi Supabase di Vercel). Tanpa ini, serverless jalan tanpa penyimpanan permanen.
- `SESSION_SECRET` — string acak ≥32 karakter, agar token sesi konsisten antar instance.
- `HR_MASTER_PASSWORD` — opsional; bila kosong, password HR Master di-klaim lewat form saat pertama kali.

## Konvensi

- Teks UI dan pesan ke pengguna ditulis dalam **Bahasa Indonesia**.
- Jaga `npm run lint` dan `npm run test` tetap hijau sebelum commit.
