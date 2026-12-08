-- Job Scan & Application Dashboard Schema (Supabase PostgreSQL)
-- Jalankan seluruh isi file ini sekali di Supabase Dashboard -> SQL Editor.

-- 1. Log per sesi scan (harian / manual)
create table if not exists public.scan_runs (
  id bigint generated always as identity primary key,
  run_date date not null default current_date,
  scan_window text not null default '24h' check (scan_window in ('24h', '7d', 'manual')),
  portals_scanned text[] not null default '{}',
  total_found int not null default 0,
  gate_rejected_summary jsonb not null default '{}'::jsonb,
  notes text,
  created_at timestamptz not null default now()
);

-- 2. Tabel utama lowongan + status lamaran terkini
create table if not exists public.jobs (
  id bigint generated always as identity primary key,
  scan_run_id bigint references public.scan_runs(id) on delete set null,
  scanned_date date not null default current_date,
  source_portal text not null check (source_portal in (
    'Jobstreet', 'Glints', 'LinkedIn', 'LinkedIn Post', 'Manual', 'Other'
  )),
  url text not null,
  title text not null,
  company text not null,
  location text,
  work_mode text not null default 'Unknown' check (work_mode in ('On-site', 'Hybrid', 'Remote', 'Unknown')),
  employment_type text not null default 'Unknown' check (employment_type in ('Full-time', 'Contract', 'Part-time', 'Unknown')),

  -- Penilaian sesuai Rubric Job Matching
  score int check (score between 0 and 100),
  score_breakdown jsonb, -- contoh: {"w": 36, "t": 25, "l": 15, "n": 8.5, "d": 7}
  tier text not null default 'Manual' check (tier in ('Apply', 'Layak', 'Stretch', 'Manual')),
  labels text[] not null default '{}',
  recommended_cv text check (recommended_cv in ('AE', 'DE', 'DS', 'DA')),
  recommended_projects text[] not null default '{}',
  listed_salary text,
  target_salary text,
  summary_reason text,

  -- Tracking Apply & Progress
  status text not null default 'Scanned' check (status in (
    'Scanned', 'Shortlisted', 'Drafted-GForm', 'Skipped',
    'Applied', 'Screening', 'Assessment', 'Interview', 'Offer',
    'Accepted', 'Rejected', 'Ghosted', 'Withdrawn'
  )),
  apply_channel text check (apply_channel in (
    'Jobstreet', 'Glints', 'Email Gmail', 'Google Form',
    'LinkedIn Easy Apply', 'Career Website', 'LinkedIn DM', 'Other'
  )),
  applied_cv text check (applied_cv in ('AE', 'DE', 'DS', 'DA')),
  applied_salary text,
  applied_at timestamptz,
  next_action text,
  next_action_date date,
  notes text,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Anti-duplikat: (url, title) agar 1 LinkedIn Post multi-posisi tetap masuk semua
  constraint jobs_url_title_unique unique (url, title)
);

-- 3. Timeline riwayat perubahan progress (append-only)
create table if not exists public.status_events (
  id bigint generated always as identity primary key,
  job_id bigint not null references public.jobs(id) on delete cascade,
  from_status text,
  to_status text not null,
  actor text not null default 'user' check (actor in ('job-scan', 'job-apply', 'user')),
  note text,
  occurred_at timestamptz not null default now()
);

-- Index untuk query harian, filter pipeline, dan timeline
create index if not exists idx_jobs_scanned_date on public.jobs (scanned_date desc, score desc);
create index if not exists idx_jobs_status on public.jobs (status, updated_at desc);
create index if not exists idx_status_events_job_id on public.status_events (job_id, occurred_at desc);

-- Auto-update updated_at setiap ada perubahan pada jobs
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_jobs_updated_at on public.jobs;
create trigger trg_jobs_updated_at
before update on public.jobs
for each row execute function public.set_updated_at();

-- Keamanan: Row Level Security (terkunci hanya untuk email pemilik)
alter table public.scan_runs enable row level security;
alter table public.jobs enable row level security;
alter table public.status_events enable row level security;

drop policy if exists "owner_all_scan_runs" on public.scan_runs;
create policy "owner_all_scan_runs" on public.scan_runs
  for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'radityaadhirajasaa@gmail.com')
  with check ((select auth.jwt() ->> 'email') = 'radityaadhirajasaa@gmail.com');

drop policy if exists "owner_all_jobs" on public.jobs;
create policy "owner_all_jobs" on public.jobs
  for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'radityaadhirajasaa@gmail.com')
  with check ((select auth.jwt() ->> 'email') = 'radityaadhirajasaa@gmail.com');

drop policy if exists "owner_all_status_events" on public.status_events;
create policy "owner_all_status_events" on public.status_events
  for all to authenticated
  using ((select auth.jwt() ->> 'email') = 'radityaadhirajasaa@gmail.com')
  with check ((select auth.jwt() ->> 'email') = 'radityaadhirajasaa@gmail.com');
