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

Sumber kebenaran adalah **Express `authStore`**, diakses frontend lewat `src/services/apiClient.ts`. Seluruh state disimpan sebagai satu dokumen JSON, dipersist ke **Upstash Redis / Vercel KV** bila env-nya diisi; bila tidak, jatuh ke `/tmp` (**tidak permanen di Vercel** — lihat catatan di bawah).

Ada jalur penyimpanan **kedua** yang masih aktif: **Firebase/Firestore** (`src/firebase.ts`, `src/services/kpiFirestore.ts`) sebagai mirror untuk HR Master. Dua sistem ini bisa saling bentrok dan dijadwalkan untuk disatukan (rencana migrasi ke Supabase).

## Environment variables (Vercel)

- `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (atau `KV_REST_API_URL` / `KV_REST_API_TOKEN`) — **wajib untuk produksi** agar data permanen. Tanpa ini, data jatuh ke `/tmp` yang terhapus antar-permintaan serverless.
- `SESSION_SECRET` — string acak ≥32 karakter, agar token sesi konsisten antar instance.
- `HR_MASTER_PASSWORD` — opsional; bila kosong, password HR Master di-klaim lewat form saat pertama kali.

## Konvensi

- Teks UI dan pesan ke pengguna ditulis dalam **Bahasa Indonesia**.
- Jaga `npm run lint` dan `npm run test` tetap hijau sebelum commit.
