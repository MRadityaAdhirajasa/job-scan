# Job Tracker Dashboard (Vue 3 + Vite + Vercel + Supabase)

Dashboard web mobile-first (+ PWA) berbasis **Vue 3 + Vite + Tailwind CSS v4** dengan **Vercel Functions (`/api/agent/*`)** dan **Supabase PostgreSQL + Auth + RLS** untuk mendata hasil scan lowongan harian (`job-scan`), daftar lamaran & channel apply (`job-apply`), serta progress pipeline.

## Arsitektur
- **Frontend**: Vue 3 (`<script setup lang="ts">`) + Vite + Tailwind CSS v4 + `@lucide/vue`, terhubung langsung ke Supabase (aman karena RLS mengunci seluruh tabel hanya ke email pemilik).
- **Backend Sync Agent**: 3 Vercel Functions di `api/agent/` (`dedup.ts`, `scan.ts`, `apply.ts`) dengan proteksi `Bearer AGENT_API_KEY` + `SUPABASE_SERVICE_ROLE_KEY`.
- **Kompatibilitas Env**: `vite.config.ts` memakai `envPrefix: ["VITE_", "NEXT_PUBLIC_"]`, jadi 4 env var di Vercel dan `.env` lokal tidak perlu diubah.

## Pengaturan Vercel
- **Framework Preset**: `Vite` (juga dideklarasikan di `vercel.json`)
- **Environment Variables**:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY` *(server-only untuk `/api/agent/*`)*
  - `AGENT_API_KEY` *(server-only untuk `/api/agent/*`)*

## Perintah Penting
- `npm run dev`: jalankan frontend lokal di `http://localhost:5173`
- `npm run build`: jalankan `vue-tsc --noEmit` + `vite build`
- `npm test`: jalankan unit test parser `job-tracker.md`
- `npm run migrate:md`: impor semua baris `../job-tracker.md` ke Supabase lewat `/api/agent/scan`
- `npm run sync:md`: sinkronisasi cepat baris baru dari `../job-tracker.md`
