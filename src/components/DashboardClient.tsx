"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  Briefcase,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Kanban,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  ACTIVE_PROGRESS_STATUSES,
  APPLIED_TAB_STATUSES,
  APPLY_CHANNELS,
  CV_VARIANTS,
  PIPELINE_STAGES,
  SOURCE_PORTALS,
  STALE_APPLIED_DAYS,
  TERMINAL_STATUSES,
  TIERS,
  daysSince,
  inferDefaultChannel,
  todayJakartaIso,
  type ApplyChannel,
  type CvVariant,
  type JobRecord,
  type JobStatus,
  type JobTier,
  type ScanRunRecord,
  type SourcePortal,
} from "@/lib/constants";
import { AddJobModal } from "./AddJobModal";
import { JobDetailDrawer } from "./JobDetailDrawer";
import {
  cvBadgeClass,
  formatShortDate,
  statusBadgeClass,
  tierBadgeClass,
} from "./ui-badges";

interface Props {
  initialJobs: JobRecord[];
  initialScanRuns: ScanRunRecord[];
  userEmail: string;
}

type MainTab = "scan" | "applied" | "pipeline";

function isHttpUrl(url: string): boolean {
  return url.startsWith("http://") || url.startsWith("https://");
}

export function DashboardClient({
  initialJobs,
  initialScanRuns,
  userEmail,
}: Props) {
  const [jobs, setJobs] = useState<JobRecord[]>(initialJobs);
  const [scanRuns, setScanRuns] = useState<ScanRunRecord[]>(initialScanRuns);
  const [activeTab, setActiveTab] = useState<MainTab>("scan");
  const [selectedJob, setSelectedJob] = useState<JobRecord | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(
    null,
  );

  // Filter Tab 1: Scan Harian
  const [search, setSearch] = useState("");
  const [scanDateFilter, setScanDateFilter] = useState<string>("all");
  const [tierFilter, setTierFilter] = useState<JobTier | "all">("all");
  const [portalFilter, setPortalFilter] = useState<SourcePortal | "all">("all");
  const [cvFilter, setCvFilter] = useState<CvVariant | "all">("all");
  const [scanStatusFilter, setScanStatusFilter] = useState<
    "all" | "unreviewed" | JobStatus
  >("all");

  // Filter Tab 2: Daftar Apply
  const [channelFilter, setChannelFilter] = useState<ApplyChannel | "all">("all");
  const [appliedCvFilter, setAppliedCvFilter] = useState<CvVariant | "all">("all");
  const [staleOnly, setStaleOnly] = useState(false);

  // State Tab 3: Pipeline
  const [showArchive, setShowArchive] = useState(false);
  const [mobileStage, setMobileStage] = useState<JobStatus>("Applied");

  function showToast(type: "ok" | "err", text: string) {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 3000);
  }

  async function refreshData() {
    setRefreshing(true);
    try {
      const res = await fetch("/api/jobs", { cache: "no-store" });
      if (!res.ok) throw new Error("Gagal memuat ulang data");
      const data = await res.json();
      setJobs(data.jobs ?? []);
      setScanRuns(data.scanRuns ?? []);
      showToast("ok", "Data diperbarui");
    } catch (err) {
      showToast("err", err instanceof Error ? err.message : "Gagal refresh");
    } finally {
      setRefreshing(false);
    }
  }

  async function quickStatusChange(
    job: JobRecord,
    nextStatus: JobStatus,
    extra?: Partial<Pick<JobRecord, "apply_channel" | "applied_cv">>,
  ) {
    const prevJobs = jobs;
    const optimistic: JobRecord = {
      ...job,
      status: nextStatus,
      apply_channel:
        extra?.apply_channel ??
        (nextStatus === "Applied" && !job.apply_channel
          ? inferDefaultChannel(job.source_portal)
          : job.apply_channel),
      applied_cv:
        extra?.applied_cv ??
        (nextStatus === "Applied" && !job.applied_cv
          ? job.recommended_cv
          : job.applied_cv),
      applied_at:
        nextStatus === "Applied" && !job.applied_at
          ? new Date().toISOString()
          : job.applied_at,
      updated_at: new Date().toISOString(),
    };

    setJobs((list) => list.map((item) => (item.id === job.id ? optimistic : item)));

    try {
      const res = await fetch(`/api/jobs/${job.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          apply_channel: optimistic.apply_channel,
          applied_cv: optimistic.applied_cv,
          event_note: `Quick update ke ${nextStatus}`,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Gagal update status");
      setJobs((list) => list.map((item) => (item.id === job.id ? payload.job : item)));
      showToast("ok", `${job.company}: ${nextStatus}`);
    } catch (err) {
      setJobs(prevJobs);
      showToast("err", err instanceof Error ? err.message : "Gagal update");
    }
  }

  // Tanggal scan unik untuk dropdown filter
  const scanDates = useMemo(() => {
    return Array.from(new Set(jobs.map((j) => j.scanned_date))).sort((a, b) =>
      b.localeCompare(a),
    );
  }, [jobs]);

  const latestScanDate = scanDates[0] ?? todayJakartaIso();

  // KPI Metrics
  const stats = useMemo(() => {
    const latestScans = jobs.filter((j) => j.scanned_date === latestScanDate);
    const latestApplyTier = latestScans.filter((j) => j.tier === "Apply").length;
    const latestLayakTier = latestScans.filter((j) => j.tier === "Layak").length;

    const unreviewed = jobs.filter(
      (j) => j.status === "Scanned" || j.status === "Shortlisted",
    ).length;
    const draftedGform = jobs.filter((j) => j.status === "Drafted-GForm").length;

    const appliedAll = jobs.filter(
      (j) => APPLIED_TAB_STATUSES.includes(j.status) && j.status !== "Drafted-GForm",
    );
    const activeProgress = jobs.filter((j) =>
      ACTIVE_PROGRESS_STATUSES.includes(j.status),
    ).length;
    const staleCount = jobs.filter((j) => {
      if (j.status !== "Applied") return false;
      const age = daysSince(j.applied_at ?? j.updated_at);
      return age !== null && age >= STALE_APPLIED_DAYS;
    }).length;

    const responseRate =
      appliedAll.length > 0
        ? Math.round((activeProgress / appliedAll.length) * 100)
        : 0;

    const cvCounts: Record<CvVariant, number> = { AE: 0, DE: 0, DS: 0, DA: 0 };
    for (const j of appliedAll) {
      const cv = j.applied_cv ?? j.recommended_cv;
      if (cv) cvCounts[cv] += 1;
    }

    return {
      latestCount: latestScans.length,
      latestApplyTier,
      latestLayakTier,
      unreviewed,
      draftedGform,
      appliedTotal: appliedAll.length,
      activeProgress,
      responseRate,
      staleCount,
      cvCounts,
    };
  }, [jobs, latestScanDate]);

  // Tab 1 filtered jobs
  const scanJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((j) => {
      if (scanDateFilter === "latest" && j.scanned_date !== latestScanDate) return false;
      if (
        scanDateFilter !== "all" &&
        scanDateFilter !== "latest" &&
        j.scanned_date !== scanDateFilter
      ) {
        return false;
      }
      if (tierFilter !== "all" && j.tier !== tierFilter) return false;
      if (portalFilter !== "all" && j.source_portal !== portalFilter) return false;
      if (cvFilter !== "all" && j.recommended_cv !== cvFilter) return false;
      if (scanStatusFilter === "unreviewed") {
        if (j.status !== "Scanned" && j.status !== "Shortlisted") return false;
      } else if (scanStatusFilter !== "all" && j.status !== scanStatusFilter) {
        return false;
      }
      if (q) {
        const hay = `${j.title} ${j.company} ${j.location ?? ""} ${j.notes ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    jobs,
    search,
    scanDateFilter,
    latestScanDate,
    tierFilter,
    portalFilter,
    cvFilter,
    scanStatusFilter,
  ]);

  // Tab 2 applied jobs & channel counts
  const allAppliedTabJobs = useMemo(
    () => jobs.filter((j) => APPLIED_TAB_STATUSES.includes(j.status)),
    [jobs],
  );

  const channelCounts = useMemo(() => {
    const counts = new Map<ApplyChannel, number>();
    for (const j of allAppliedTabJobs) {
      const ch = j.apply_channel ?? inferDefaultChannel(j.source_portal);
      counts.set(ch, (counts.get(ch) ?? 0) + 1);
    }
    return counts;
  }, [allAppliedTabJobs]);

  const appliedJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allAppliedTabJobs
      .filter((j) => {
        const ch = j.apply_channel ?? inferDefaultChannel(j.source_portal);
        if (channelFilter !== "all" && ch !== channelFilter) return false;
        const cv = j.applied_cv ?? j.recommended_cv;
        if (appliedCvFilter !== "all" && cv !== appliedCvFilter) return false;
        if (staleOnly) {
          const age = daysSince(j.applied_at ?? j.updated_at);
          if (j.status !== "Applied" || age === null || age < STALE_APPLIED_DAYS) {
            return false;
          }
        }
        if (q) {
          const hay = `${j.title} ${j.company} ${ch} ${j.notes ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        (b.applied_at ?? b.updated_at).localeCompare(a.applied_at ?? a.updated_at),
      );
  }, [allAppliedTabJobs, channelFilter, appliedCvFilter, staleOnly, search]);

  // Tab 3 pipeline stages
  const visibleStages = useMemo(
    () => (showArchive ? [...PIPELINE_STAGES, ...TERMINAL_STATUSES] : [...PIPELINE_STAGES]),
    [showArchive],
  );

  const pipelineByStage = useMemo(() => {
    const map = new Map<JobStatus, JobRecord[]>();
    for (const s of [...PIPELINE_STAGES, ...TERMINAL_STATUSES]) {
      map.set(s, []);
    }
    for (const j of allAppliedTabJobs) {
      map.get(j.status)?.push(j);
    }
    return map;
  }, [allAppliedTabJobs]);

  const activeMobileStage = visibleStages.includes(mobileStage)
    ? mobileStage
    : visibleStages[0];

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100 pb-24 md:pb-10">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              <Briefcase className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold text-white truncate">Job Tracker</h1>
              <p className="text-[11px] text-slate-400 truncate hidden sm:block">
                {userEmail}
              </p>
            </div>
          </div>

          {/* Desktop Tab Switcher */}
          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-1"
          >
            {(
              [
                ["scan", "Scan Harian", Sparkles, stats.unreviewed],
                ["applied", "Daftar Apply", Send, allAppliedTabJobs.length],
                ["pipeline", "Pipeline", Kanban, stats.activeProgress],
              ] as const
            ).map(([key, label, Icon, badge]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  activeTab === key
                    ? "bg-emerald-500 text-slate-950 font-semibold"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-mono ${
                    activeTab === key
                      ? "bg-slate-950/20 text-slate-950"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  {badge}
                </span>
              </button>
            ))}
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={refreshData}
              disabled={refreshing}
              aria-label="Refresh data"
              className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Tambah
            </button>
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                aria-label="Keluar"
                title="Keluar"
                className="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-400 hover:bg-slate-800 hover:text-rose-300 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pt-4 space-y-5">
        {/* KPI Strip */}
        <section
          aria-label="Ringkasan KPI"
          className="grid grid-cols-2 lg:grid-cols-4 gap-3"
        >
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="text-[11px] text-slate-400">
              Scan {formatShortDate(latestScanDate)}
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-white">{stats.latestCount}</span>
              <span className="text-[11px] text-emerald-400">
                {stats.latestApplyTier} Apply
              </span>
              <span className="text-[11px] text-sky-400">
                {stats.latestLayakTier} Layak
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="text-[11px] text-slate-400">Belum Direview</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-white">{stats.unreviewed}</span>
              {stats.draftedGform > 0 && (
                <span className="text-[11px] text-amber-300">
                  +{stats.draftedGform} G-Form
                </span>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="text-[11px] text-slate-400">Total Applied</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-white">{stats.appliedTotal}</span>
              <span className="text-[11px] font-mono text-slate-400 truncate">
                AE:{stats.cvCounts.AE} DE:{stats.cvCounts.DE} DS:{stats.cvCounts.DS} DA:
                {stats.cvCounts.DA}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="text-[11px] text-slate-400">Active / Response Rate</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold text-emerald-400">
                {stats.activeProgress}
              </span>
              <span className="text-xs text-slate-300">{stats.responseRate}%</span>
              {stats.staleCount > 0 && (
                <span className="text-[11px] text-amber-400">
                  {stats.staleCount} stale
                </span>
              )}
            </div>
          </div>
        </section>

        {/* TAB 1: HASIL SCAN HARIAN */}
        {activeTab === "scan" && (
          <section className="space-y-4">
            {/* Filter Bar */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari posisi, perusahaan, lokasi, atau catatan..."
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-950 pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <select
                  aria-label="Filter tanggal scan"
                  value={scanDateFilter}
                  onChange={(e) => setScanDateFilter(e.target.value)}
                  className="rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
                >
                  <option value="all">Semua Tanggal</option>
                  <option value="latest">Terbaru ({formatShortDate(latestScanDate)})</option>
                  {scanDates.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter tier"
                  value={tierFilter}
                  onChange={(e) => setTierFilter(e.target.value as JobTier | "all")}
                  className="rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
                >
                  <option value="all">Semua Tier</option>
                  {TIERS.map((t) => (
                    <option key={t} value={t}>
                      Tier: {t}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter portal"
                  value={portalFilter}
                  onChange={(e) => setPortalFilter(e.target.value as SourcePortal | "all")}
                  className="rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
                >
                  <option value="all">Semua Portal</option>
                  {SOURCE_PORTALS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter CV"
                  value={cvFilter}
                  onChange={(e) => setCvFilter(e.target.value as CvVariant | "all")}
                  className="rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
                >
                  <option value="all">Semua CV</option>
                  {CV_VARIANTS.map((cv) => (
                    <option key={cv} value={cv}>
                      CV {cv}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter status"
                  value={scanStatusFilter}
                  onChange={(e) =>
                    setScanStatusFilter(
                      e.target.value as "all" | "unreviewed" | JobStatus,
                    )
                  }
                  className="col-span-2 sm:col-span-1 rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
                >
                  <option value="all">Semua Status</option>
                  <option value="unreviewed">Belum Review</option>
                  <option value="Scanned">Scanned</option>
                  <option value="Shortlisted">Shortlisted</option>
                  <option value="Drafted-GForm">Drafted-GForm</option>
                  <option value="Applied">Applied</option>
                  <option value="Skipped">Skipped</option>
                </select>
              </div>
            </div>

            {/* Riwayat Scan Runs singkat (jika ada) */}
            {scanRuns.length > 0 && (
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {scanRuns.slice(0, 5).map((run) => (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() =>
                      setScanDateFilter((curr) =>
                        curr === run.run_date ? "all" : run.run_date,
                      )
                    }
                    className={`shrink-0 rounded-xl border px-3 py-1.5 text-left text-[11px] transition cursor-pointer ${
                      scanDateFilter === run.run_date
                        ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-200"
                        : "border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <span className="font-semibold text-slate-200">
                      {formatShortDate(run.run_date)}
                    </span>{" "}
                    · {run.total_found} temuan ({run.scan_window})
                  </button>
                ))}
              </div>
            )}

            <div className="text-xs text-slate-400">
              Menampilkan <strong className="text-white">{scanJobs.length}</strong> dari{" "}
              {jobs.length} lowongan
            </div>

            {scanJobs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-400">
                Belum ada lowongan yang cocok dengan filter ini.
              </div>
            ) : (
              <>
                {/* Mobile Card List */}
                <div className="space-y-3 md:hidden">
                  {scanJobs.map((job) => (
                    <article
                      key={job.id}
                      className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {job.score !== null && (
                            <span
                              className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${tierBadgeClass(job.tier)}`}
                            >
                              {job.score} · {job.tier}
                            </span>
                          )}
                          <span
                            className={`rounded-md border px-2 py-0.5 text-[11px] ${statusBadgeClass(job.status)}`}
                          >
                            {job.status}
                          </span>
                          {job.recommended_cv && (
                            <span
                              className={`rounded-md border px-1.5 py-0.5 text-[11px] font-mono ${cvBadgeClass(job.recommended_cv)}`}
                            >
                              {job.recommended_cv}
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-500">
                          {formatShortDate(job.scanned_date)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedJob(job)}
                        className="block w-full text-left cursor-pointer"
                      >
                        <h3 className="text-sm font-semibold text-white leading-snug">
                          {job.title}
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {job.company} · {job.source_portal}
                          {job.location ? ` · ${job.location}` : ""}
                        </p>
                      </button>

                      {(job.target_salary || job.notes) && (
                        <p className="text-xs text-slate-300 line-clamp-2">
                          {job.target_salary && (
                            <span className="text-emerald-300 font-medium mr-1.5">
                              {job.target_salary}
                            </span>
                          )}
                          {job.notes}
                        </p>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        {isHttpUrl(job.url) && (
                          <a
                            href={job.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            JD
                          </a>
                        )}
                        {job.status !== "Applied" && (
                          <button
                            type="button"
                            onClick={() => quickStatusChange(job, "Applied")}
                            className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark Applied
                          </button>
                        )}
                        {job.status === "Scanned" && (
                          <button
                            type="button"
                            onClick={() => quickStatusChange(job, "Shortlisted")}
                            aria-label="Shortlist"
                            className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-2 text-violet-300 cursor-pointer"
                          >
                            <Bookmark className="h-4 w-4" />
                          </button>
                        )}
                        {job.status !== "Skipped" && job.status !== "Applied" && (
                          <button
                            type="button"
                            onClick={() => quickStatusChange(job, "Skipped")}
                            aria-label="Skip lowongan"
                            className="rounded-xl border border-slate-700 p-2 text-slate-400 hover:text-rose-300 cursor-pointer"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedJob(job)}
                          className="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                        >
                          Detail
                        </button>
                      </div>
                    </article>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 bg-slate-900/90 text-slate-400">
                      <tr>
                        <th className="px-3.5 py-3 font-medium">Tgl</th>
                        <th className="px-3.5 py-3 font-medium">Skor</th>
                        <th className="px-3.5 py-3 font-medium">Posisi & Perusahaan</th>
                        <th className="px-3.5 py-3 font-medium">Portal</th>
                        <th className="px-3.5 py-3 font-medium">CV</th>
                        <th className="px-3.5 py-3 font-medium">Status</th>
                        <th className="px-3.5 py-3 font-medium">Gaji / Catatan</th>
                        <th className="px-3.5 py-3 font-medium text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {scanJobs.map((job) => (
                        <tr
                          key={job.id}
                          className="hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="px-3.5 py-3 whitespace-nowrap text-slate-400">
                            {formatShortDate(job.scanned_date)}
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-md border px-2 py-0.5 font-semibold ${tierBadgeClass(job.tier)}`}
                            >
                              {job.score ?? "-"} · {job.tier}
                            </span>
                          </td>
                          <td className="px-3.5 py-3 max-w-xs">
                            <button
                              type="button"
                              onClick={() => setSelectedJob(job)}
                              className="text-left group cursor-pointer"
                            >
                              <div className="font-semibold text-white group-hover:text-emerald-300">
                                {job.title}
                              </div>
                              <div className="text-slate-400">
                                {job.company}
                                {job.location ? ` · ${job.location}` : ""}
                              </div>
                            </button>
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap text-slate-300">
                            {job.source_portal}
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            {job.recommended_cv && (
                              <span
                                className={`inline-flex rounded-md border px-1.5 py-0.5 font-mono ${cvBadgeClass(job.recommended_cv)}`}
                              >
                                {job.recommended_cv}
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-md border px-2 py-0.5 ${statusBadgeClass(job.status)}`}
                            >
                              {job.status}
                            </span>
                          </td>
                          <td className="px-3.5 py-3 max-w-xs">
                            <div className="text-slate-300 line-clamp-2">
                              {job.target_salary && (
                                <span className="text-emerald-300 font-medium mr-1.5">
                                  {job.target_salary}
                                </span>
                              )}
                              {job.notes ?? "-"}
                            </div>
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {isHttpUrl(job.url) && (
                                <a
                                  href={job.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Buka lowongan"
                                  className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              )}
                              {job.status !== "Applied" && (
                                <button
                                  type="button"
                                  onClick={() => quickStatusChange(job, "Applied")}
                                  title="Tandai Applied"
                                  className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                                >
                                  Applied
                                </button>
                              )}
                              {job.status !== "Skipped" && job.status !== "Applied" && (
                                <button
                                  type="button"
                                  onClick={() => quickStatusChange(job, "Skipped")}
                                  title="Skip"
                                  className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-400 hover:text-rose-300 cursor-pointer"
                                >
                                  Skip
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setSelectedJob(job)}
                                className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800 cursor-pointer"
                              >
                                Detail
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        )}

        {/* TAB 2: DAFTAR APPLY (WHERE APPLIED) */}
        {activeTab === "applied" && (
          <section className="space-y-4">
            {/* Channel Pills */}
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
              <button
                type="button"
                onClick={() => setChannelFilter("all")}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  channelFilter === "all"
                    ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                    : "border-slate-800 bg-slate-900 text-slate-400"
                }`}
              >
                Semua Channel ({allAppliedTabJobs.length})
              </button>
              {APPLY_CHANNELS.map((ch) => {
                const count = channelCounts.get(ch) ?? 0;
                if (count === 0 && channelFilter !== ch) return null;
                return (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setChannelFilter(ch)}
                    className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      channelFilter === ch
                        ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-800 bg-slate-900 text-slate-300"
                    }`}
                  >
                    {ch} ({count})
                  </button>
                );
              })}
            </div>

            {/* Filter Controls */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari lamaran..."
                  className="w-full rounded-xl border border-slate-700/80 bg-slate-900 pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <select
                aria-label="Filter CV dipakai"
                value={appliedCvFilter}
                onChange={(e) => setAppliedCvFilter(e.target.value as CvVariant | "all")}
                className="rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
              >
                <option value="all">Semua CV</option>
                {CV_VARIANTS.map((cv) => (
                  <option key={cv} value={cv}>
                    CV {cv}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setStaleOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer ${
                  staleOnly
                    ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                    : "border-slate-800 bg-slate-900 text-slate-300"
                }`}
              >
                <AlertCircle className="h-3.5 w-3.5" />
                Stale &gt;{STALE_APPLIED_DAYS}h ({stats.staleCount})
              </button>
            </div>

            {appliedJobs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-800 p-8 text-center space-y-2">
                <p className="text-sm text-slate-400">
                  Belum ada data lamaran yang cocok dengan filter ini.
                </p>
                <button
                  type="button"
                  onClick={() => setAddOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Catat Lamaran Manual
                </button>
              </div>
            ) : (
              <>
                {/* Mobile Cards */}
                <div className="space-y-3 md:hidden">
                  {appliedJobs.map((job) => {
                    const ch = job.apply_channel ?? inferDefaultChannel(job.source_portal);
                    const cv = job.applied_cv ?? job.recommended_cv;
                    const age = daysSince(job.applied_at ?? job.updated_at);
                    const isStale =
                      job.status === "Applied" &&
                      age !== null &&
                      age >= STALE_APPLIED_DAYS;

                    return (
                      <article
                        key={job.id}
                        onClick={() => setSelectedJob(job)}
                        className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 space-y-2 cursor-pointer active:scale-[0.99] transition"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`rounded-md border px-2 py-0.5 text-xs font-medium ${statusBadgeClass(job.status)}`}
                          >
                            {job.status}
                          </span>
                          <span
                            className={`text-[11px] ${
                              isStale ? "text-amber-400 font-medium" : "text-slate-400"
                            }`}
                          >
                            {age !== null ? `${age} hari lalu` : "-"}
                          </span>
                        </div>

                        <div>
                          <h3 className="text-sm font-semibold text-white">{job.title}</h3>
                          <p className="text-xs text-slate-400">{job.company}</p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="rounded-md bg-slate-800 px-2 py-0.5 text-slate-200">
                            {job.source_portal === ch
                              ? ch
                              : `${job.source_portal} -> ${ch}`}
                          </span>
                          {cv && (
                            <span
                              className={`rounded-md border px-1.5 py-0.5 font-mono ${cvBadgeClass(cv)}`}
                            >
                              CV {cv}
                            </span>
                          )}
                          {(job.applied_salary || job.target_salary) && (
                            <span className="text-emerald-300">
                              {job.applied_salary ?? job.target_salary}
                            </span>
                          )}
                        </div>

                        {job.next_action && (
                          <div className="flex items-center gap-1.5 text-[11px] text-sky-300 pt-1 border-t border-slate-800">
                            <Calendar className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {job.next_action}
                              {job.next_action_date
                                ? ` (${formatShortDate(job.next_action_date)})`
                                : ""}
                            </span>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 bg-slate-900/90 text-slate-400">
                      <tr>
                        <th className="px-3.5 py-3 font-medium">Tgl Apply</th>
                        <th className="px-3.5 py-3 font-medium">Posisi & Perusahaan</th>
                        <th className="px-3.5 py-3 font-medium">Portal -&gt; Channel</th>
                        <th className="px-3.5 py-3 font-medium">CV</th>
                        <th className="px-3.5 py-3 font-medium">Gaji Dipasang</th>
                        <th className="px-3.5 py-3 font-medium">Stage</th>
                        <th className="px-3.5 py-3 font-medium">Usia</th>
                        <th className="px-3.5 py-3 font-medium">Next Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {appliedJobs.map((job) => {
                        const ch =
                          job.apply_channel ?? inferDefaultChannel(job.source_portal);
                        const cv = job.applied_cv ?? job.recommended_cv;
                        const age = daysSince(job.applied_at ?? job.updated_at);
                        const isStale =
                          job.status === "Applied" &&
                          age !== null &&
                          age >= STALE_APPLIED_DAYS;

                        return (
                          <tr
                            key={job.id}
                            onClick={() => setSelectedJob(job)}
                            className="hover:bg-slate-800/40 cursor-pointer"
                          >
                            <td className="px-3.5 py-3 whitespace-nowrap text-slate-400">
                              {formatShortDate(job.applied_at ?? job.scanned_date)}
                            </td>
                            <td className="px-3.5 py-3">
                              <div className="font-semibold text-white">{job.title}</div>
                              <div className="text-slate-400">{job.company}</div>
                            </td>
                            <td className="px-3.5 py-3 whitespace-nowrap text-slate-200">
                              {job.source_portal === ch ? (
                                ch
                              ) : (
                                <span className="inline-flex items-center gap-1">
                                  <span className="text-slate-400">
                                    {job.source_portal}
                                  </span>
                                  <ArrowRight className="h-3 w-3 text-slate-500" />
                                  <span>{ch}</span>
                                </span>
                              )}
                            </td>
                            <td className="px-3.5 py-3 whitespace-nowrap">
                              {cv && (
                                <span
                                  className={`inline-flex rounded-md border px-1.5 py-0.5 font-mono ${cvBadgeClass(cv)}`}
                                >
                                  {cv}
                                </span>
                              )}
                            </td>
                            <td className="px-3.5 py-3 whitespace-nowrap text-emerald-300">
                              {job.applied_salary ?? job.target_salary ?? "-"}
                            </td>
                            <td className="px-3.5 py-3 whitespace-nowrap">
                              <span
                                className={`inline-flex rounded-md border px-2 py-0.5 ${statusBadgeClass(job.status)}`}
                              >
                                {job.status}
                              </span>
                            </td>
                            <td
                              className={`px-3.5 py-3 whitespace-nowrap ${
                                isStale ? "text-amber-400 font-semibold" : "text-slate-400"
                              }`}
                            >
                              {age !== null ? `${age} hari` : "-"}
                            </td>
                            <td className="px-3.5 py-3 text-slate-300 max-w-xs truncate">
                              {job.next_action ? (
                                <>
                                  {job.next_action}
                                  {job.next_action_date
                                    ? ` (${formatShortDate(job.next_action_date)})`
                                    : ""}
                                </>
                              ) : (
                                <span className="text-slate-500">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        )}

        {/* TAB 3: PROGRESS PIPELINE */}
        {activeTab === "pipeline" && (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-slate-400">
                Ketuk kartu untuk ubah stage, tambah catatan interview, atau cek timeline.
              </p>
              <button
                type="button"
                onClick={() => setShowArchive((v) => !v)}
                className={`shrink-0 rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  showArchive
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : "border-slate-800 bg-slate-900 text-slate-300"
                }`}
              >
                {showArchive ? "Sembunyikan Arsip" : "Tampilkan Arsip"}
              </button>
            </div>

            {/* Mobile Stage Pills + Single Column List */}
            <div className="lg:hidden space-y-3">
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {visibleStages.map((stage) => {
                  const count = pipelineByStage.get(stage)?.length ?? 0;
                  const active = activeMobileStage === stage;
                  return (
                    <button
                      key={stage}
                      type="button"
                      onClick={() => setMobileStage(stage)}
                      className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                        active
                          ? "border-emerald-500 bg-emerald-500 text-slate-950 font-semibold"
                          : "border-slate-800 bg-slate-900 text-slate-300"
                      }`}
                    >
                      {stage}
                      <span
                        className={`rounded-full px-1.5 text-[10px] font-mono ${
                          active
                            ? "bg-slate-950/20 text-slate-950"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2.5">
                {(pipelineByStage.get(activeMobileStage) ?? []).length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-500">
                    Belum ada lamaran di stage {activeMobileStage}.
                  </div>
                ) : (
                  (pipelineByStage.get(activeMobileStage) ?? []).map((job) => (
                    <PipelineCard
                      key={job.id}
                      job={job}
                      onSelect={() => setSelectedJob(job)}
                    />
                  ))
                )}
              </div>
            </div>

            {/* Desktop Kanban Columns */}
            <div className="hidden lg:grid lg:grid-cols-3 xl:grid-cols-6 gap-3 items-start">
              {PIPELINE_STAGES.map((stage) => {
                const items = pipelineByStage.get(stage) ?? [];
                return (
                  <div
                    key={stage}
                    className="rounded-2xl border border-slate-800 bg-slate-900/50 p-2.5 space-y-2.5 min-h-[260px]"
                  >
                    <div className="flex items-center justify-between px-1">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${statusBadgeClass(stage)}`}
                      >
                        {stage}
                      </span>
                      <span className="text-xs font-mono text-slate-400">
                        {items.length}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {items.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-800/80 p-4 text-center text-[11px] text-slate-600">
                          Kosong
                        </div>
                      ) : (
                        items.map((job) => (
                          <PipelineCard
                            key={job.id}
                            job={job}
                            onSelect={() => setSelectedJob(job)}
                          />
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Archive Row */}
            {showArchive && (
              <div className="hidden lg:grid lg:grid-cols-4 gap-3 items-start pt-2">
                {TERMINAL_STATUSES.map((stage) => {
                  const items = pipelineByStage.get(stage) ?? [];
                  return (
                    <div
                      key={stage}
                      className="rounded-2xl border border-slate-800/80 bg-slate-900/30 p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between px-1">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${statusBadgeClass(stage)}`}
                        >
                          {stage}
                        </span>
                        <span className="text-xs font-mono text-slate-500">
                          {items.length}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {items.map((job) => (
                          <PipelineCard
                            key={job.id}
                            job={job}
                            onSelect={() => setSelectedJob(job)}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi bawah HP"
        className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-slate-950/95 backdrop-blur-md px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              ["scan", "Scan", Sparkles, stats.unreviewed],
              ["applied", "Applied", Send, allAppliedTabJobs.length],
              ["pipeline", "Pipeline", Kanban, stats.activeProgress],
            ] as const
          ).map(([key, label, Icon, badge]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`flex flex-col items-center justify-center rounded-xl py-1.5 text-[11px] font-medium cursor-pointer ${
                activeTab === key ? "text-emerald-400" : "text-slate-400"
              }`}
            >
              <div className="relative">
                <Icon className="h-5 w-5" />
                {badge > 0 && (
                  <span className="absolute -right-3 -top-1 rounded-full bg-slate-800 px-1.5 text-[9px] font-mono text-slate-200">
                    {badge}
                  </span>
                )}
              </div>
              <span className="mt-0.5">{label}</span>
            </button>
          ))}

          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="flex flex-col items-center justify-center rounded-xl py-1.5 text-[11px] font-medium text-emerald-400 cursor-pointer"
          >
            <Plus className="h-5 w-5" />
            <span className="mt-0.5">Tambah</span>
          </button>
        </div>
      </nav>

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-full border px-4 py-2 text-xs font-medium shadow-xl ${
            toast.type === "ok"
              ? "border-emerald-500/40 bg-slate-900 text-emerald-300"
              : "border-rose-500/40 bg-slate-900 text-rose-300"
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Detail Drawer */}
      {selectedJob && (
        <JobDetailDrawer
          key={selectedJob.id}
          job={selectedJob}
          onClose={() => setSelectedJob(null)}
          onUpdated={(updated) => {
            setJobs((list) => list.map((j) => (j.id === updated.id ? updated : j)));
            setSelectedJob(updated);
            showToast("ok", "Perubahan disimpan");
          }}
          onDeleted={(id) => {
            setJobs((list) => list.filter((j) => j.id !== id));
            showToast("ok", "Lowongan dihapus");
          }}
        />
      )}

      {/* Add Manual Modal */}
      <AddJobModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onCreated={(created) => {
          setJobs((list) => [created, ...list]);
          showToast("ok", `Tersimpan: ${created.company}`);
        }}
      />
    </div>
  );
}

function PipelineCard({
  job,
  onSelect,
}: {
  job: JobRecord;
  onSelect: () => void;
}) {
  const ch = job.apply_channel ?? inferDefaultChannel(job.source_portal);
  const cv = job.applied_cv ?? job.recommended_cv;
  const age = daysSince(job.applied_at ?? job.updated_at);
  const isStale =
    job.status === "Applied" && age !== null && age >= STALE_APPLIED_DAYS;

  return (
    <button
      type="button"
      onClick={onSelect}
      className="w-full text-left rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-1.5 hover:border-slate-700 transition cursor-pointer"
    >
      <div className="text-xs font-semibold text-white leading-snug line-clamp-2">
        {job.title}
      </div>
      <div className="text-[11px] text-slate-400 truncate">{job.company}</div>
      <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[10px]">
        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">{ch}</span>
        {cv && (
          <span
            className={`rounded border px-1.5 py-0.5 font-mono ${cvBadgeClass(cv)}`}
          >
            {cv}
          </span>
        )}
        {age !== null && (
          <span className={isStale ? "text-amber-400 font-semibold" : "text-slate-500"}>
            {age}h
          </span>
        )}
      </div>
      {job.next_action && (
        <div className="text-[10px] text-sky-300 truncate pt-1 border-t border-slate-800/80">
          {job.next_action}
          {job.next_action_date ? ` (${formatShortDate(job.next_action_date)})` : ""}
        </div>
      )}
    </button>
  );
}
