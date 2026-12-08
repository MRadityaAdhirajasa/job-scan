# Job Tracker Dashboard

Personal mobile-first web dashboard (+ PWA) untuk mendata hasil **scan lowongan kerja harian** (`job-scan`), memantau **channel lamaran** (`job-apply`), dan melacak **progress pipeline** dari `Scanned` hingga `Interview` / `Offer`.

## System Flow

![Job Tracker End-to-End Flow](docs/flow-architecture.svg)

## Screenshots

### 1. Hasil Scan Harian (Scoring, Filter Tanggal/Tier/Portal/CV & Quick Actions)
![Scan Harian](docs/screenshot-scan-harian.jpg)

### 2. Daftar Apply (Tracking Portal Sumber -> Channel Apply, CV & Usia Lamaran)
![Daftar Apply](docs/screenshot-daftar-apply.png)

## Tech Stack
- **Frontend**: Vue 3 (`<script setup lang="ts">`), Vite, Tailwind CSS v4, `@lucide/vue`, PWA (`manifest.webmanifest`)
- **Backend Sync API**: Vercel Functions (`api/agent/dedup.ts`, `api/agent/scan.ts`, `api/agent/apply.ts`) + Zod validation + Bearer `AGENT_API_KEY`
- **Database & Auth**: Supabase PostgreSQL (`scan_runs`, `jobs`, `status_events`) dengan `UNIQUE(url, title)` dan owner-only Row Level Security (RLS)
- **Automation Bridge**: CLI lokal `scripts/job-sync.mjs` dan parser migrasi `scripts/migrate-md.mjs`

## Setup & Deployment (Vercel + Supabase)
1. Jalankan `supabase/schema.sql` di Supabase SQL Editor.
2. Buat 1 user pemilik di **Supabase Auth -> Users** (*Auto Confirm User*) dan matikan public sign-up.
3. Deploy repo ini ke Vercel dengan **Framework Preset: `Vite`** dan isi 4 Environment Variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` *(server-only untuk `/api/agent/*`)*
   - `AGENT_API_KEY` *(server-only untuk `/api/agent/*`)*
4. Salin `.env.example` ke `.env` lokal lalu isi `DASHBOARD_API_URL` dengan URL produksi Vercel untuk sinkronisasi otomatis.

## Perintah Penting
- `npm run dev`: jalankan frontend lokal (`http://localhost:5173`)
- `npm run build`: jalankan `vue-tsc --noEmit && vite build`
- `npm test`: jalankan unit test parser `job-tracker.md`
- `npm run migrate:md`: impor seluruh baris `../job-tracker.md` ke Supabase lewat `/api/agent/scan`
- `npm run sync:md`: sinkronisasi baris baru dari `../job-tracker.md`
