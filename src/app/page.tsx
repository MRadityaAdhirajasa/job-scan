import { redirect } from "next/navigation";
import { DashboardClient } from "@/components/DashboardClient";
import type { JobRecord, ScanRunRecord } from "@/lib/constants";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  if (!isSupabaseConfigured()) {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-slate-950 text-slate-100 p-4">
        <div className="max-w-lg w-full rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4">
          <h1 className="text-lg font-semibold text-white">
            Setup Supabase Belum Diisi
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Salin <code className="text-emerald-300">.env.example</code> menjadi{" "}
            <code className="text-emerald-300">.env.local</code>, isi key project
            Supabase Anda, lalu jalankan <code className="text-emerald-300">supabase/schema.sql</code>{" "}
            di Supabase SQL Editor.
          </p>
          <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-400">
            <li>Buat project gratis di Supabase, lalu jalankan SQL di <code>supabase/schema.sql</code>.</li>
            <li>Di Supabase Auth, buat 1 akun email milik Anda dan matikan public sign-up.</li>
            <li>Isi env vars di <code>.env.local</code> (lokal) dan Vercel Project Settings.</li>
            <li>Restart server dan refresh halaman ini.</li>
          </ol>
        </div>
      </main>
    );
  }

  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [jobsRes, runsRes] = await Promise.all([
    supabase
      .from("jobs")
      .select("*")
      .order("scanned_date", { ascending: false })
      .order("score", { ascending: false, nullsFirst: false })
      .order("id", { ascending: false })
      .limit(1000),
    supabase
      .from("scan_runs")
      .select("*")
      .order("run_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  if (jobsRes.error) {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-slate-950 text-slate-100 p-4">
        <div className="max-w-md rounded-2xl border border-rose-500/30 bg-slate-900 p-6 space-y-2">
          <h1 className="text-base font-semibold text-rose-300">
            Gagal Membaca Database Supabase
          </h1>
          <p className="text-xs text-slate-300">{jobsRes.error.message}</p>
          <p className="text-xs text-slate-500">
            Pastikan <code>supabase/schema.sql</code> sudah dijalankan dan email login
            sesuai dengan policy RLS.
          </p>
        </div>
      </main>
    );
  }

  return (
    <DashboardClient
      initialJobs={(jobsRes.data ?? []) as JobRecord[]}
      initialScanRuns={(runsRes.data ?? []) as ScanRunRecord[]}
      userEmail={user.email ?? ""}
    />
  );
}
