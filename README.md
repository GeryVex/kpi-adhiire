# KPI Pulse — PT Adhilintas Reinsurance Brokers

Aplikasi evaluasi KPI triwulanan berbasis web untuk PT Adhilintas Reinsurance Brokers dengan pembagian akses terpisah (HR Master, Direktur, Atasan Divisi, dan Karyawan), termasuk tabel bukti pengerjaan Placement 14-kolom, export Excel mingguan (`.xlsx`), serta pool bersama Renewal Tahun Sebelumnya (*siapa cepat dia dapat*).

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Aplikasi berjalan di `http://localhost:3000`.

## Publish ke GitHub & Deploy ke Vercel

Proyek ini sudah dikonfigurasi untuk berjalan langsung di Vercel (`vercel.json` + Serverless Function `api/[...route].ts` dan `api/index.ts` yang meneruskan seluruh endpoint `/api/*` ke Express).

1. **Push ke GitHub** melalui panel GitHub di AI Studio (atau `git push`).
2. **Import ke Vercel**:
   - Buka [Vercel Dashboard](https://vercel.com/new) dan pilih repository GitHub ini.
   - Framework preset biarkan **Vite** (atau otomatis membaca `vercel.json`: Build Command `npm run build`, Output Directory `dist`).
3. **Atur Environment Variables di Vercel** (*Project Settings → Environment Variables*):
   - `HR_MASTER_PASSWORD` *(disarankan)*: Password akun **HR (Master)** untuk mengaktifkan akun karyawan/atasan dan mengelola absensi. Jika dikosongkan, form aktivasi pertama kali akan muncul di halaman login.
   - `SESSION_SECRET` *(sangat disarankan untuk produksi)*: String acak panjang (minimal 32 karakter) agar token login pengguna tetap konsisten antar instance serverless Vercel.
   - `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` *(atau `KV_REST_API_URL` & `KV_REST_API_TOKEN` dari Vercel Marketplace Upstash Redis)*: Disarankan agar seluruh data penilaian, akun, dan status rebutan pool Renewal tersimpan permanen lintas instance dan deployment. Tanpa Redis, server fallback ke penyimpanan sementara `/tmp` di container serverless.
4. Klik **Deploy**.
