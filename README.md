# Job Tracker Dashboard (Vercel + Supabase)

Dashboard web mobile-first (+ PWA) untuk mendata hasil scan lowongan harian (`job-scan`), daftar lamaran & channel apply (`job-apply`), dan progress pipeline (dari `Scanned` sampai `Interview` / `Offer`).

## Langkah Setup Cepat (10 Menit)

### 1. Setup Database & Auth di Supabase
1. Buat project baru gratis di [Supabase](https://supabase.com/).
2. Buka **SQL Editor**, copy-paste seluruh isi `supabase/schema.sql`, lalu klik **Run**.
3. Buka **Authentication -> Users -> Add user**, buat 1 akun dengan email `radityaadhirajasaa@gmail.com` dan password kuat (centang *Auto Confirm User*).
4. Buka **Authentication -> Sign In / Providers -> Email**, lalu **matikan "Allow new users to sign up"** agar tidak ada orang lain yang bisa mendaftar.
5. Buka **Project Settings -> API Keys**, catat:
   - Project URL (`NEXT_PUBLIC_SUPABASE_URL`)
   - Publishable / Anon key (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`)
   - Secret / Service Role key (`SUPABASE_SERVICE_ROLE_KEY`)

### 2. Isi Environment Variables Lokal
Salin `.env.example` menjadi `.env.local`, lalu buat `AGENT_API_KEY` acak:
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Masukkan ke `.env.local` (file ini sudah masuk `.gitignore`, jangan pernah di-commit).

### 3. Deploy ke Vercel (Agar Bisa Dibuka di HP)
1. Push folder `dashboard/` ini sebagai repo GitHub terpisah (folder induk berisi CV tidak ikut ter-push).
2. Import repo di [Vercel](https://vercel.com/).
3. Masukkan 4 env vars di **Vercel -> Project Settings -> Environment Variables**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `AGENT_API_KEY`
4. Deploy. Setelah mendapat URL (mis. `https://bejo-job-tracker.vercel.app`), ubah `DASHBOARD_API_URL` di `.env.local` PC lokal ke URL Vercel tersebut.

### 4. Impor 47 Data Lama dari `job-tracker.md`
Cek hasil parsing dulu tanpa kirim:
```powershell
npm run migrate:dry
```
Lalu kirim ke Supabase lewat API:
```powershell
npm run migrate:md
```

### 5. Pasang di Home Screen HP (PWA)
Buka URL Vercel di Chrome Android atau Safari iOS -> Login 1 kali -> pilih **Add to Home Screen / Tambahkan ke Layar Utama**.

## Perintah Penting
- `npm run dev`: jalankan dashboard lokal di `http://localhost:3000`
- `npm run build`: verifikasi build produksi Next.js
- `npm test`: jalankan unit test parser & validasi
- `npm run migrate:dry`: preview hasil parsing `../job-tracker.md`
- `npm run migrate:md`: impor semua baris `../job-tracker.md` ke Supabase
- `npm run sync:md`: sinkronisasi cepat baris baru dari `../job-tracker.md`
