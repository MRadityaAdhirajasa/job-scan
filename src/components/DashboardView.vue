<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  Briefcase,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Kanban,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  XCircle,
} from "@lucide/vue";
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
  isHttpUrl,
  todayJakartaIso,
  type ApplyChannel,
  type CvVariant,
  type JobRecord,
  type JobStatus,
  type JobTier,
  type ScanRunRecord,
  type SourcePortal,
} from "@/lib/constants";
import {
  cvBadgeClass,
  formatShortDate,
  statusBadgeClass,
  tierBadgeClass,
} from "@/lib/badges";
import { fetchDashboardData, updateJob } from "@/lib/jobs-api";
import { getSupabase } from "@/lib/supabase";
import AddJobModal from "./AddJobModal.vue";
import JobDetailDrawer from "./JobDetailDrawer.vue";
import PipelineCard from "./PipelineCard.vue";

defineProps<{ userEmail: string }>();

type MainTab = "scan" | "applied" | "pipeline";

const jobs = ref<JobRecord[]>([]);
const scanRuns = ref<ScanRunRecord[]>([]);
const initialLoading = ref(true);
const loadError = ref<string | null>(null);
const refreshing = ref(false);

const activeTab = ref<MainTab>("scan");
const selectedJob = ref<JobRecord | null>(null);
const addOpen = ref(false);
const toast = ref<{ type: "ok" | "err"; text: string } | null>(null);

// Filter Tab 1: Scan Harian
const search = ref("");
const scanDateFilter = ref<string>("all");
const tierFilter = ref<JobTier | "all">("all");
const portalFilter = ref<SourcePortal | "all">("all");
const cvFilter = ref<CvVariant | "all">("all");
const scanStatusFilter = ref<"all" | "unreviewed" | JobStatus>("all");

// Filter Tab 2: Daftar Apply
const channelFilter = ref<ApplyChannel | "all">("all");
const appliedCvFilter = ref<CvVariant | "all">("all");
const staleOnly = ref(false);

// State Tab 3: Pipeline
const showArchive = ref(false);
const mobileStage = ref<JobStatus>("Applied");

function showToast(type: "ok" | "err", text: string) {
  toast.value = { type, text };
  window.setTimeout(() => {
    if (toast.value?.text === text) toast.value = null;
  }, 3000);
}

async function loadData(isRefresh = false) {
  if (isRefresh) refreshing.value = true;
  else initialLoading.value = true;
  loadError.value = null;

  try {
    const data = await fetchDashboardData();
    jobs.value = data.jobs;
    scanRuns.value = data.scanRuns;
    if (isRefresh) showToast("ok", "Data diperbarui");
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Gagal memuat database";
    if (isRefresh) showToast("err", msg);
    else loadError.value = msg;
  } finally {
    initialLoading.value = false;
    refreshing.value = false;
  }
}

onMounted(() => {
  void loadData(false);
});

async function handleSignOut() {
  await getSupabase().auth.signOut();
}

async function quickStatusChange(job: JobRecord, nextStatus: JobStatus) {
  const prevJobs = jobs.value;
  const nextChannel =
    nextStatus === "Applied" && !job.apply_channel
      ? inferDefaultChannel(job.source_portal)
      : job.apply_channel;
  const nextCv =
    nextStatus === "Applied" && !job.applied_cv
      ? job.recommended_cv
      : job.applied_cv;

  const optimistic: JobRecord = {
    ...job,
    status: nextStatus,
    apply_channel: nextChannel,
    applied_cv: nextCv,
    applied_at:
      nextStatus === "Applied" && !job.applied_at
        ? new Date().toISOString()
        : job.applied_at,
    updated_at: new Date().toISOString(),
  };

  jobs.value = jobs.value.map((item) => (item.id === job.id ? optimistic : item));

  try {
    const { job: updated } = await updateJob(job, {
      status: nextStatus,
      apply_channel: nextChannel,
      applied_cv: nextCv,
      event_note: `Quick update ke ${nextStatus}`,
    });
    jobs.value = jobs.value.map((item) => (item.id === job.id ? updated : item));
    showToast("ok", `${job.company}: ${nextStatus}`);
  } catch (err) {
    jobs.value = prevJobs;
    showToast("err", err instanceof Error ? err.message : "Gagal update");
  }
}

function handleJobUpdated(updated: JobRecord) {
  jobs.value = jobs.value.map((j) => (j.id === updated.id ? updated : j));
  selectedJob.value = updated;
  showToast("ok", "Perubahan disimpan");
}

function handleJobDeleted(id: number) {
  jobs.value = jobs.value.filter((j) => j.id !== id);
  showToast("ok", "Lowongan dihapus");
}

function handleJobCreated(created: JobRecord) {
  jobs.value = [created, ...jobs.value];
  showToast("ok", `Tersimpan: ${created.company}`);
}

const scanDates = computed(() =>
  Array.from(new Set(jobs.value.map((j) => j.scanned_date))).sort((a, b) =>
    b.localeCompare(a),
  ),
);

const latestScanDate = computed(() => scanDates.value[0] ?? todayJakartaIso());

const stats = computed(() => {
  const latestScans = jobs.value.filter(
    (j) => j.scanned_date === latestScanDate.value,
  );
  const latestApplyTier = latestScans.filter((j) => j.tier === "Apply").length;
  const latestLayakTier = latestScans.filter((j) => j.tier === "Layak").length;

  const unreviewed = jobs.value.filter(
    (j) => j.status === "Scanned" || j.status === "Shortlisted",
  ).length;
  const draftedGform = jobs.value.filter(
    (j) => j.status === "Drafted-GForm",
  ).length;

  const appliedAll = jobs.value.filter(
    (j) => APPLIED_TAB_STATUSES.includes(j.status) && j.status !== "Drafted-GForm",
  );
  const activeProgress = jobs.value.filter((j) =>
    ACTIVE_PROGRESS_STATUSES.includes(j.status),
  ).length;
  const staleCount = jobs.value.filter((j) => {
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
});

const scanJobs = computed(() => {
  const q = search.value.trim().toLowerCase();
  return jobs.value.filter((j) => {
    if (scanDateFilter.value === "latest" && j.scanned_date !== latestScanDate.value) {
      return false;
    }
    if (
      scanDateFilter.value !== "all" &&
      scanDateFilter.value !== "latest" &&
      j.scanned_date !== scanDateFilter.value
    ) {
      return false;
    }
    if (tierFilter.value !== "all" && j.tier !== tierFilter.value) return false;
    if (portalFilter.value !== "all" && j.source_portal !== portalFilter.value) {
      return false;
    }
    if (cvFilter.value !== "all" && j.recommended_cv !== cvFilter.value) return false;
    if (scanStatusFilter.value === "unreviewed") {
      if (j.status !== "Scanned" && j.status !== "Shortlisted") return false;
    } else if (
      scanStatusFilter.value !== "all" &&
      j.status !== scanStatusFilter.value
    ) {
      return false;
    }
    if (q) {
      const hay =
        `${j.title} ${j.company} ${j.location ?? ""} ${j.notes ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
});

const allAppliedTabJobs = computed(() =>
  jobs.value.filter((j) => APPLIED_TAB_STATUSES.includes(j.status)),
);

const channelCounts = computed(() => {
  const counts = new Map<ApplyChannel, number>();
  for (const j of allAppliedTabJobs.value) {
    const ch = j.apply_channel ?? inferDefaultChannel(j.source_portal);
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  return counts;
});

const visibleChannels = computed(() =>
  APPLY_CHANNELS.filter(
    (ch) => (channelCounts.value.get(ch) ?? 0) > 0 || channelFilter.value === ch,
  ),
);

const appliedJobs = computed(() => {
  const q = search.value.trim().toLowerCase();
  return allAppliedTabJobs.value
    .filter((j) => {
      const ch = j.apply_channel ?? inferDefaultChannel(j.source_portal);
      if (channelFilter.value !== "all" && ch !== channelFilter.value) return false;
      const cv = j.applied_cv ?? j.recommended_cv;
      if (appliedCvFilter.value !== "all" && cv !== appliedCvFilter.value) {
        return false;
      }
      if (staleOnly.value) {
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
});

const visibleStages = computed<JobStatus[]>(() =>
  showArchive.value
    ? [...PIPELINE_STAGES, ...TERMINAL_STATUSES]
    : [...PIPELINE_STAGES],
);

const pipelineByStage = computed(() => {
  const map = new Map<JobStatus, JobRecord[]>();
  for (const s of [...PIPELINE_STAGES, ...TERMINAL_STATUSES]) {
    map.set(s, []);
  }
  for (const j of allAppliedTabJobs.value) {
    map.get(j.status)?.push(j);
  }
  return map;
});

const activeMobileStage = computed<JobStatus>(() =>
  visibleStages.value.includes(mobileStage.value)
    ? mobileStage.value
    : visibleStages.value[0],
);

function jobChannel(job: JobRecord): ApplyChannel {
  return job.apply_channel ?? inferDefaultChannel(job.source_portal);
}

function jobCv(job: JobRecord): CvVariant | null {
  return job.applied_cv ?? job.recommended_cv;
}

function jobAge(job: JobRecord): number | null {
  return daysSince(job.applied_at ?? job.updated_at);
}

function jobIsStale(job: JobRecord): boolean {
  const age = jobAge(job);
  return job.status === "Applied" && age !== null && age >= STALE_APPLIED_DAYS;
}

const navItems = computed(
  () =>
    [
      {
        key: "scan" as const,
        label: "Scan Harian",
        short: "Scan",
        icon: Sparkles,
        badge: stats.value.unreviewed,
      },
      {
        key: "applied" as const,
        label: "Daftar Apply",
        short: "Applied",
        icon: Send,
        badge: allAppliedTabJobs.value.length,
      },
      {
        key: "pipeline" as const,
        label: "Pipeline",
        short: "Pipeline",
        icon: Kanban,
        badge: stats.value.activeProgress,
      },
    ] as const,
);
</script>

<template>
  <div class="min-h-dvh bg-slate-950 text-slate-100 pb-24 md:pb-10">
    <!-- Top Bar -->
    <header
      class="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md"
    >
      <div
        class="mx-auto max-w-7xl px-4 h-14 flex items-center justify-between gap-3"
      >
        <div class="flex items-center gap-2.5 min-w-0">
          <div
            class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
          >
            <Briefcase class="h-4 w-4" />
          </div>
          <div class="min-w-0">
            <h1 class="text-sm font-semibold text-white truncate">Job Tracker</h1>
            <p class="text-[11px] text-slate-400 truncate hidden sm:block">
              {{ userEmail }}
            </p>
          </div>
        </div>

        <!-- Desktop Tabs -->
        <nav
          aria-label="Navigasi utama"
          class="hidden md:flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-1"
        >
          <button
            v-for="item in navItems"
            :key="item.key"
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer"
            :class="
              activeTab === item.key
                ? 'bg-emerald-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            "
            @click="activeTab = item.key"
          >
            <component :is="item.icon" class="h-3.5 w-3.5" />
            {{ item.label }}
            <span
              class="rounded-full px-1.5 py-0.5 text-[10px] font-mono"
              :class="
                activeTab === item.key
                  ? 'bg-slate-950/20 text-slate-950'
                  : 'bg-slate-800 text-slate-400'
              "
            >
              {{ item.badge }}
            </span>
          </button>
        </nav>

        <!-- Actions -->
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            :disabled="refreshing"
            aria-label="Refresh data"
            class="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-50 cursor-pointer"
            @click="loadData(true)"
          >
            <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': refreshing }" />
          </button>
          <button
            type="button"
            class="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
            @click="addOpen = true"
          >
            <Plus class="h-4 w-4" />
            Tambah
          </button>
          <button
            type="button"
            aria-label="Keluar"
            title="Keluar"
            class="rounded-xl border border-slate-800 bg-slate-900 p-2 text-slate-400 hover:bg-slate-800 hover:text-rose-300 cursor-pointer"
            @click="handleSignOut"
          >
            <LogOut class="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>

    <!-- Initial Loading / Error -->
    <main
      v-if="initialLoading"
      class="mx-auto max-w-7xl px-4 py-16 flex items-center justify-center gap-2 text-sm text-slate-400"
    >
      <Loader2 class="h-4 w-4 animate-spin text-emerald-400" />
      Memuat data lowongan...
    </main>

    <main v-else-if="loadError" class="mx-auto max-w-md px-4 py-16">
      <div
        class="rounded-2xl border border-rose-500/30 bg-slate-900 p-6 space-y-3"
      >
        <h2 class="text-base font-semibold text-rose-300">
          Gagal Membaca Database Supabase
        </h2>
        <p class="text-xs text-slate-300">{{ loadError }}</p>
        <button
          type="button"
          class="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 cursor-pointer"
          @click="loadData(false)"
        >
          Coba Lagi
        </button>
      </div>
    </main>

    <!-- Main Dashboard -->
    <main v-else class="mx-auto max-w-7xl px-4 pt-4 space-y-5">
      <!-- KPI Strip -->
      <section aria-label="Ringkasan KPI" class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div class="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
          <div class="text-[11px] text-slate-400">
            Scan {{ formatShortDate(latestScanDate) }}
          </div>
          <div class="mt-1 flex items-baseline gap-2">
            <span class="text-2xl font-bold text-white">{{ stats.latestCount }}</span>
            <span class="text-[11px] text-emerald-400">
              {{ stats.latestApplyTier }} Apply
            </span>
            <span class="text-[11px] text-sky-400">
              {{ stats.latestLayakTier }} Layak
            </span>
          </div>
        </div>

        <div class="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
          <div class="text-[11px] text-slate-400">Belum Direview</div>
          <div class="mt-1 flex items-baseline gap-2">
            <span class="text-2xl font-bold text-white">{{ stats.unreviewed }}</span>
            <span v-if="stats.draftedGform > 0" class="text-[11px] text-amber-300">
              +{{ stats.draftedGform }} G-Form
            </span>
          </div>
        </div>

        <div class="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
          <div class="text-[11px] text-slate-400">Total Applied</div>
          <div class="mt-1 flex items-baseline gap-2">
            <span class="text-2xl font-bold text-white">{{ stats.appliedTotal }}</span>
            <span class="text-[11px] font-mono text-slate-400 truncate">
              AE:{{ stats.cvCounts.AE }} DE:{{ stats.cvCounts.DE }} DS:{{
                stats.cvCounts.DS
              }}
              DA:{{ stats.cvCounts.DA }}
            </span>
          </div>
        </div>

        <div class="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
          <div class="text-[11px] text-slate-400">Active / Response Rate</div>
          <div class="mt-1 flex items-baseline gap-2">
            <span class="text-2xl font-bold text-emerald-400">
              {{ stats.activeProgress }}
            </span>
            <span class="text-xs text-slate-300">{{ stats.responseRate }}%</span>
            <span v-if="stats.staleCount > 0" class="text-[11px] text-amber-400">
              {{ stats.staleCount }} stale
            </span>
          </div>
        </div>
      </section>

      <!-- TAB 1: SCAN HARIAN -->
      <section v-if="activeTab === 'scan'" class="space-y-4">
        <div
          class="rounded-2xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5"
        >
          <div class="relative">
            <Search
              class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500"
            />
            <input
              v-model="search"
              type="search"
              placeholder="Cari posisi, perusahaan, lokasi, atau catatan..."
              class="w-full rounded-xl border border-slate-700/80 bg-slate-950 pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <select
              v-model="scanDateFilter"
              aria-label="Filter tanggal scan"
              class="rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">Semua Tanggal</option>
              <option value="latest">
                Terbaru ({{ formatShortDate(latestScanDate) }})
              </option>
              <option v-for="d in scanDates" :key="d" :value="d">{{ d }}</option>
            </select>

            <select
              v-model="tierFilter"
              aria-label="Filter tier"
              class="rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">Semua Tier</option>
              <option v-for="t in TIERS" :key="t" :value="t">Tier: {{ t }}</option>
            </select>

            <select
              v-model="portalFilter"
              aria-label="Filter portal"
              class="rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">Semua Portal</option>
              <option v-for="p in SOURCE_PORTALS" :key="p" :value="p">
                {{ p }}
              </option>
            </select>

            <select
              v-model="cvFilter"
              aria-label="Filter CV"
              class="rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">Semua CV</option>
              <option v-for="cv in CV_VARIANTS" :key="cv" :value="cv">
                CV {{ cv }}
              </option>
            </select>

            <select
              v-model="scanStatusFilter"
              aria-label="Filter status"
              class="col-span-2 sm:col-span-1 rounded-xl border border-slate-700/80 bg-slate-950 px-2.5 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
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

        <div
          v-if="scanRuns.length > 0"
          class="flex gap-2 overflow-x-auto no-scrollbar pb-0.5"
        >
          <button
            v-for="run in scanRuns.slice(0, 5)"
            :key="run.id"
            type="button"
            class="shrink-0 rounded-xl border px-3 py-1.5 text-left text-[11px] transition cursor-pointer"
            :class="
              scanDateFilter === run.run_date
                ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
                : 'border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
            "
            @click="
              scanDateFilter = scanDateFilter === run.run_date ? 'all' : run.run_date
            "
          >
            <span class="font-semibold text-slate-200">
              {{ formatShortDate(run.run_date) }}
            </span>
            · {{ run.total_found }} temuan ({{ run.scan_window }})
          </button>
        </div>

        <div class="text-xs text-slate-400">
          Menampilkan <strong class="text-white">{{ scanJobs.length }}</strong> dari
          {{ jobs.length }} lowongan
        </div>

        <div
          v-if="scanJobs.length === 0"
          class="rounded-2xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-400"
        >
          Belum ada lowongan yang cocok dengan filter ini.
        </div>

        <template v-else>
          <!-- Mobile Card List -->
          <div class="space-y-3 md:hidden">
            <article
              v-for="job in scanJobs"
              :key="job.id"
              class="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 space-y-2.5"
            >
              <div class="flex items-start justify-between gap-2">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span
                    v-if="job.score !== null"
                    class="rounded-md border px-2 py-0.5 text-xs font-semibold"
                    :class="tierBadgeClass(job.tier)"
                  >
                    {{ job.score }} · {{ job.tier }}
                  </span>
                  <span
                    class="rounded-md border px-2 py-0.5 text-[11px]"
                    :class="statusBadgeClass(job.status)"
                  >
                    {{ job.status }}
                  </span>
                  <span
                    v-if="job.recommended_cv"
                    class="rounded-md border px-1.5 py-0.5 text-[11px] font-mono"
                    :class="cvBadgeClass(job.recommended_cv)"
                  >
                    {{ job.recommended_cv }}
                  </span>
                </div>
                <span class="shrink-0 text-[11px] text-slate-500">
                  {{ formatShortDate(job.scanned_date) }}
                </span>
              </div>

              <button
                type="button"
                class="block w-full text-left cursor-pointer"
                @click="selectedJob = job"
              >
                <h3 class="text-sm font-semibold text-white leading-snug">
                  {{ job.title }}
                </h3>
                <p class="text-xs text-slate-400 mt-0.5">
                  {{ job.company }} · {{ job.source_portal }}
                  <template v-if="job.location"> · {{ job.location }}</template>
                </p>
              </button>

              <p
                v-if="job.target_salary || job.notes"
                class="text-xs text-slate-300 line-clamp-2"
              >
                <span
                  v-if="job.target_salary"
                  class="text-emerald-300 font-medium mr-1.5"
                >
                  {{ job.target_salary }}
                </span>
                {{ job.notes }}
              </p>

              <div class="flex items-center gap-2 pt-1">
                <a
                  v-if="isHttpUrl(job.url)"
                  :href="job.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
                >
                  <ExternalLink class="h-3.5 w-3.5" />
                  JD
                </a>
                <button
                  v-if="job.status !== 'Applied'"
                  type="button"
                  class="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                  @click="quickStatusChange(job, 'Applied')"
                >
                  <CheckCircle2 class="h-3.5 w-3.5" />
                  Mark Applied
                </button>
                <button
                  v-if="job.status === 'Scanned'"
                  type="button"
                  aria-label="Shortlist"
                  class="rounded-xl border border-violet-500/30 bg-violet-500/10 p-2 text-violet-300 cursor-pointer"
                  @click="quickStatusChange(job, 'Shortlisted')"
                >
                  <Bookmark class="h-4 w-4" />
                </button>
                <button
                  v-if="job.status !== 'Skipped' && job.status !== 'Applied'"
                  type="button"
                  aria-label="Skip lowongan"
                  class="rounded-xl border border-slate-700 p-2 text-slate-400 hover:text-rose-300 cursor-pointer"
                  @click="quickStatusChange(job, 'Skipped')"
                >
                  <XCircle class="h-4 w-4" />
                </button>
                <button
                  type="button"
                  class="rounded-xl border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                  @click="selectedJob = job"
                >
                  Detail
                </button>
              </div>
            </article>
          </div>

          <!-- Desktop Table -->
          <div
            class="hidden md:block overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60"
          >
            <table class="w-full text-left text-xs">
              <thead
                class="border-b border-slate-800 bg-slate-900/90 text-slate-400"
              >
                <tr>
                  <th class="px-3.5 py-3 font-medium">Tgl</th>
                  <th class="px-3.5 py-3 font-medium">Skor</th>
                  <th class="px-3.5 py-3 font-medium">Posisi &amp; Perusahaan</th>
                  <th class="px-3.5 py-3 font-medium">Portal</th>
                  <th class="px-3.5 py-3 font-medium">CV</th>
                  <th class="px-3.5 py-3 font-medium">Status</th>
                  <th class="px-3.5 py-3 font-medium">Gaji / Catatan</th>
                  <th class="px-3.5 py-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800/70">
                <tr
                  v-for="job in scanJobs"
                  :key="job.id"
                  class="hover:bg-slate-800/40 transition-colors"
                >
                  <td class="px-3.5 py-3 whitespace-nowrap text-slate-400">
                    {{ formatShortDate(job.scanned_date) }}
                  </td>
                  <td class="px-3.5 py-3 whitespace-nowrap">
                    <span
                      class="inline-flex rounded-md border px-2 py-0.5 font-semibold"
                      :class="tierBadgeClass(job.tier)"
                    >
                      {{ job.score ?? "-" }} · {{ job.tier }}
                    </span>
                  </td>
                  <td class="px-3.5 py-3 max-w-xs">
                    <button
                      type="button"
                      class="text-left group cursor-pointer"
                      @click="selectedJob = job"
                    >
                      <div
                        class="font-semibold text-white group-hover:text-emerald-300"
                      >
                        {{ job.title }}
                      </div>
                      <div class="text-slate-400">
                        {{ job.company }}
                        <template v-if="job.location">
                          · {{ job.location }}
                        </template>
                      </div>
                    </button>
                  </td>
                  <td class="px-3.5 py-3 whitespace-nowrap text-slate-300">
                    {{ job.source_portal }}
                  </td>
                  <td class="px-3.5 py-3 whitespace-nowrap">
                    <span
                      v-if="job.recommended_cv"
                      class="inline-flex rounded-md border px-1.5 py-0.5 font-mono"
                      :class="cvBadgeClass(job.recommended_cv)"
                    >
                      {{ job.recommended_cv }}
                    </span>
                  </td>
                  <td class="px-3.5 py-3 whitespace-nowrap">
                    <span
                      class="inline-flex rounded-md border px-2 py-0.5"
                      :class="statusBadgeClass(job.status)"
                    >
                      {{ job.status }}
                    </span>
                  </td>
                  <td class="px-3.5 py-3 max-w-xs">
                    <div class="text-slate-300 line-clamp-2">
                      <span
                        v-if="job.target_salary"
                        class="text-emerald-300 font-medium mr-1.5"
                      >
                        {{ job.target_salary }}
                      </span>
                      {{ job.notes ?? "-" }}
                    </div>
                  </td>
                  <td class="px-3.5 py-3 whitespace-nowrap text-right">
                    <div class="inline-flex items-center gap-1.5">
                      <a
                        v-if="isHttpUrl(job.url)"
                        :href="job.url"
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Buka lowongan"
                        class="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                      >
                        <ExternalLink class="h-3.5 w-3.5" />
                      </a>
                      <button
                        v-if="job.status !== 'Applied'"
                        type="button"
                        title="Tandai Applied"
                        class="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                        @click="quickStatusChange(job, 'Applied')"
                      >
                        Applied
                      </button>
                      <button
                        v-if="job.status !== 'Skipped' && job.status !== 'Applied'"
                        type="button"
                        title="Skip"
                        class="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-400 hover:text-rose-300 cursor-pointer"
                        @click="quickStatusChange(job, 'Skipped')"
                      >
                        Skip
                      </button>
                      <button
                        type="button"
                        class="rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800 cursor-pointer"
                        @click="selectedJob = job"
                      >
                        Detail
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </section>

      <!-- TAB 2: DAFTAR APPLY -->
      <section v-if="activeTab === 'applied'" class="space-y-4">
        <div class="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            class="shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer"
            :class="
              channelFilter === 'all'
                ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-800 bg-slate-900 text-slate-400'
            "
            @click="channelFilter = 'all'"
          >
            Semua Channel ({{ allAppliedTabJobs.length }})
          </button>
          <button
            v-for="ch in visibleChannels"
            :key="ch"
            type="button"
            class="shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer"
            :class="
              channelFilter === ch
                ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-800 bg-slate-900 text-slate-300'
            "
            @click="channelFilter = ch"
          >
            {{ ch }} ({{ channelCounts.get(ch) ?? 0 }})
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <div class="relative flex-1 min-w-[200px]">
            <Search
              class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500"
            />
            <input
              v-model="search"
              type="search"
              placeholder="Cari lamaran..."
              class="w-full rounded-xl border border-slate-700/80 bg-slate-900 pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <select
            v-model="appliedCvFilter"
            aria-label="Filter CV dipakai"
            class="rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
          >
            <option value="all">Semua CV</option>
            <option v-for="cv in CV_VARIANTS" :key="cv" :value="cv">
              CV {{ cv }}
            </option>
          </select>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer"
            :class="
              staleOnly
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                : 'border-slate-800 bg-slate-900 text-slate-300'
            "
            @click="staleOnly = !staleOnly"
          >
            <AlertCircle class="h-3.5 w-3.5" />
            Stale &gt;{{ STALE_APPLIED_DAYS }}h ({{ stats.staleCount }})
          </button>
        </div>

        <div
          v-if="appliedJobs.length === 0"
          class="rounded-2xl border border-dashed border-slate-800 p-8 text-center space-y-2"
        >
          <p class="text-sm text-slate-400">
            Belum ada data lamaran yang cocok dengan filter ini.
          </p>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 cursor-pointer"
            @click="addOpen = true"
          >
            <Plus class="h-4 w-4" />
            Catat Lamaran Manual
          </button>
        </div>

        <template v-else>
          <!-- Mobile Cards -->
          <div class="space-y-3 md:hidden">
            <article
              v-for="job in appliedJobs"
              :key="job.id"
              class="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 space-y-2 cursor-pointer active:scale-[0.99] transition"
              @click="selectedJob = job"
            >
              <div class="flex items-center justify-between gap-2">
                <span
                  class="rounded-md border px-2 py-0.5 text-xs font-medium"
                  :class="statusBadgeClass(job.status)"
                >
                  {{ job.status }}
                </span>
                <span
                  class="text-[11px]"
                  :class="
                    jobIsStale(job)
                      ? 'text-amber-400 font-medium'
                      : 'text-slate-400'
                  "
                >
                  {{ jobAge(job) !== null ? `${jobAge(job)} hari lalu` : "-" }}
                </span>
              </div>

              <div>
                <h3 class="text-sm font-semibold text-white">{{ job.title }}</h3>
                <p class="text-xs text-slate-400">{{ job.company }}</p>
              </div>

              <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span class="rounded-md bg-slate-800 px-2 py-0.5 text-slate-200">
                  {{
                    job.source_portal === jobChannel(job)
                      ? jobChannel(job)
                      : `${job.source_portal} -> ${jobChannel(job)}`
                  }}
                </span>
                <span
                  v-if="jobCv(job)"
                  class="rounded-md border px-1.5 py-0.5 font-mono"
                  :class="cvBadgeClass(jobCv(job))"
                >
                  CV {{ jobCv(job) }}
                </span>
                <span
                  v-if="job.applied_salary || job.target_salary"
                  class="text-emerald-300"
                >
                  {{ job.applied_salary ?? job.target_salary }}
                </span>
              </div>

              <div
                v-if="job.next_action"
                class="flex items-center gap-1.5 text-[11px] text-sky-300 pt-1 border-t border-slate-800"
              >
                <Calendar class="h-3.5 w-3.5 shrink-0" />
                <span>
                  {{ job.next_action }}
                  <template v-if="job.next_action_date">
                    ({{ formatShortDate(job.next_action_date) }})
                  </template>
                </span>
              </div>
            </article>
          </div>

          <!-- Desktop Table -->
          <div
            class="hidden md:block overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/60"
          >
            <table class="w-full text-left text-xs">
              <thead
                class="border-b border-slate-800 bg-slate-900/90 text-slate-400"
              >
                <tr>
                  <th class="px-3.5 py-3 font-medium">Tgl Apply</th>
                  <th class="px-3.5 py-3 font-medium">Posisi &amp; Perusahaan</th>
                  <th class="px-3.5 py-3 font-medium">Portal -&gt; Channel</th>
                  <th class="px-3.5 py-3 font-medium">CV</th>
                  <th class="px-3.5 py-3 font-medium">Gaji Dipasang</th>
                  <th class="px-3.5 py-3 font-medium">Stage</th>
                  <th class="px-3.5 py-3 font-medium">Usia</th>
                  <th class="px-3.5 py-3 font-medium">Next Action</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-800/70">
                <tr
                  v-for="job in appliedJobs"
                  :key="job.id"
                  class="hover:bg-slate-800/40 cursor-pointer"
                  @click="selectedJob = job"
                >
                  <td class="px-3.5 py-3 whitespace-nowrap text-slate-400">
                    {{ formatShortDate(job.applied_at ?? job.scanned_date) }}
                  </td>
                  <td class="px-3.5 py-3">
                    <div class="font-semibold text-white">{{ job.title }}</div>
                    <div class="text-slate-400">{{ job.company }}</div>
                  </td>
                  <td class="px-3.5 py-3 whitespace-nowrap text-slate-200">
                    <template v-if="job.source_portal === jobChannel(job)">
                      {{ jobChannel(job) }}
                    </template>
                    <span v-else class="inline-flex items-center gap-1">
                      <span class="text-slate-400">{{ job.source_portal }}</span>
                      <ArrowRight class="h-3 w-3 text-slate-500" />
                      <span>{{ jobChannel(job) }}</span>
                    </span>
                  </td>
                  <td class="px-3.5 py-3 whitespace-nowrap">
                    <span
                      v-if="jobCv(job)"
                      class="inline-flex rounded-md border px-1.5 py-0.5 font-mono"
                      :class="cvBadgeClass(jobCv(job))"
                    >
                      {{ jobCv(job) }}
                    </span>
                  </td>
                  <td class="px-3.5 py-3 whitespace-nowrap text-emerald-300">
                    {{ job.applied_salary ?? job.target_salary ?? "-" }}
                  </td>
                  <td class="px-3.5 py-3 whitespace-nowrap">
                    <span
                      class="inline-flex rounded-md border px-2 py-0.5"
                      :class="statusBadgeClass(job.status)"
                    >
                      {{ job.status }}
                    </span>
                  </td>
                  <td
                    class="px-3.5 py-3 whitespace-nowrap"
                    :class="
                      jobIsStale(job)
                        ? 'text-amber-400 font-semibold'
                        : 'text-slate-400'
                    "
                  >
                    {{ jobAge(job) !== null ? `${jobAge(job)} hari` : "-" }}
                  </td>
                  <td class="px-3.5 py-3 text-slate-300 max-w-xs truncate">
                    <template v-if="job.next_action">
                      {{ job.next_action }}
                      <template v-if="job.next_action_date">
                        ({{ formatShortDate(job.next_action_date) }})
                      </template>
                    </template>
                    <span v-else class="text-slate-500">-</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </section>

      <!-- TAB 3: PROGRESS PIPELINE -->
      <section v-if="activeTab === 'pipeline'" class="space-y-4">
        <div class="flex items-center justify-between gap-2">
          <p class="text-xs text-slate-400">
            Ketuk kartu untuk ubah stage, tambah catatan interview, atau cek
            timeline.
          </p>
          <button
            type="button"
            class="shrink-0 rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer"
            :class="
              showArchive
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-800 bg-slate-900 text-slate-300'
            "
            @click="showArchive = !showArchive"
          >
            {{ showArchive ? "Sembunyikan Arsip" : "Tampilkan Arsip" }}
          </button>
        </div>

        <!-- Mobile Stage Pills -->
        <div class="lg:hidden space-y-3">
          <div class="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            <button
              v-for="stage in visibleStages"
              :key="stage"
              type="button"
              class="shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer"
              :class="
                activeMobileStage === stage
                  ? 'border-emerald-500 bg-emerald-500 text-slate-950 font-semibold'
                  : 'border-slate-800 bg-slate-900 text-slate-300'
              "
              @click="mobileStage = stage"
            >
              {{ stage }}
              <span
                class="rounded-full px-1.5 text-[10px] font-mono"
                :class="
                  activeMobileStage === stage
                    ? 'bg-slate-950/20 text-slate-950'
                    : 'bg-slate-800 text-slate-400'
                "
              >
                {{ pipelineByStage.get(stage)?.length ?? 0 }}
              </span>
            </button>
          </div>

          <div class="space-y-2.5">
            <div
              v-if="(pipelineByStage.get(activeMobileStage) ?? []).length === 0"
              class="rounded-2xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-500"
            >
              Belum ada lamaran di stage {{ activeMobileStage }}.
            </div>
            <PipelineCard
              v-for="job in pipelineByStage.get(activeMobileStage) ?? []"
              :key="job.id"
              :job="job"
              @select="selectedJob = $event"
            />
          </div>
        </div>

        <!-- Desktop Kanban -->
        <div class="hidden lg:grid lg:grid-cols-3 xl:grid-cols-6 gap-3 items-start">
          <div
            v-for="stage in PIPELINE_STAGES"
            :key="stage"
            class="rounded-2xl border border-slate-800 bg-slate-900/50 p-2.5 space-y-2.5 min-h-[260px]"
          >
            <div class="flex items-center justify-between px-1">
              <span
                class="rounded-md border px-2 py-0.5 text-xs font-semibold"
                :class="statusBadgeClass(stage)"
              >
                {{ stage }}
              </span>
              <span class="text-xs font-mono text-slate-400">
                {{ pipelineByStage.get(stage)?.length ?? 0 }}
              </span>
            </div>

            <div class="space-y-2">
              <div
                v-if="(pipelineByStage.get(stage) ?? []).length === 0"
                class="rounded-xl border border-dashed border-slate-800/80 p-4 text-center text-[11px] text-slate-600"
              >
                Kosong
              </div>
              <PipelineCard
                v-for="job in pipelineByStage.get(stage) ?? []"
                :key="job.id"
                :job="job"
                @select="selectedJob = $event"
              />
            </div>
          </div>
        </div>

        <!-- Desktop Archive Row -->
        <div
          v-if="showArchive"
          class="hidden lg:grid lg:grid-cols-4 gap-3 items-start pt-2"
        >
          <div
            v-for="stage in TERMINAL_STATUSES"
            :key="stage"
            class="rounded-2xl border border-slate-800/80 bg-slate-900/30 p-2.5 space-y-2"
          >
            <div class="flex items-center justify-between px-1">
              <span
                class="rounded-md border px-2 py-0.5 text-xs font-semibold"
                :class="statusBadgeClass(stage)"
              >
                {{ stage }}
              </span>
              <span class="text-xs font-mono text-slate-500">
                {{ pipelineByStage.get(stage)?.length ?? 0 }}
              </span>
            </div>
            <div class="space-y-2">
              <PipelineCard
                v-for="job in pipelineByStage.get(stage) ?? []"
                :key="job.id"
                :job="job"
                @select="selectedJob = $event"
              />
            </div>
          </div>
        </div>
      </section>
    </main>

    <!-- Mobile Bottom Navigation -->
    <nav
      aria-label="Navigasi bawah HP"
      class="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-slate-950/95 backdrop-blur-md px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      <div class="grid grid-cols-4 gap-1">
        <button
          v-for="item in navItems"
          :key="item.key"
          type="button"
          class="flex flex-col items-center justify-center rounded-xl py-1.5 text-[11px] font-medium cursor-pointer"
          :class="activeTab === item.key ? 'text-emerald-400' : 'text-slate-400'"
          @click="activeTab = item.key"
        >
          <div class="relative">
            <component :is="item.icon" class="h-5 w-5" />
            <span
              v-if="item.badge > 0"
              class="absolute -right-3 -top-1 rounded-full bg-slate-800 px-1.5 text-[9px] font-mono text-slate-200"
            >
              {{ item.badge }}
            </span>
          </div>
          <span class="mt-0.5">{{ item.short }}</span>
        </button>

        <button
          type="button"
          class="flex flex-col items-center justify-center rounded-xl py-1.5 text-[11px] font-medium text-emerald-400 cursor-pointer"
          @click="addOpen = true"
        >
          <Plus class="h-5 w-5" />
          <span class="mt-0.5">Tambah</span>
        </button>
      </div>
    </nav>

    <!-- Toast -->
    <div
      v-if="toast"
      role="status"
      class="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-full border px-4 py-2 text-xs font-medium shadow-xl"
      :class="
        toast.type === 'ok'
          ? 'border-emerald-500/40 bg-slate-900 text-emerald-300'
          : 'border-rose-500/40 bg-slate-900 text-rose-300'
      "
    >
      {{ toast.text }}
    </div>

    <!-- Detail Drawer -->
    <JobDetailDrawer
      v-if="selectedJob"
      :job="selectedJob"
      @close="selectedJob = null"
      @updated="handleJobUpdated"
      @deleted="handleJobDeleted"
    />

    <!-- Add Manual Modal -->
    <AddJobModal
      v-if="addOpen"
      @close="addOpen = false"
      @created="handleJobCreated"
    />
  </div>
</template>
