<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  Calendar,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Save,
  Trash2,
  X,
} from "@lucide/vue";
import {
  APPLY_CHANNELS,
  CV_VARIANTS,
  JOB_STATUSES,
  inferDefaultChannel,
  isHttpUrl,
  type ApplyChannel,
  type CvVariant,
  type JobRecord,
  type JobStatus,
  type StatusEventRecord,
} from "@/lib/constants";
import {
  cvBadgeClass,
  formatDateTime,
  formatShortDate,
  statusBadgeClass,
  tierBadgeClass,
} from "@/lib/badges";
import { deleteJob, fetchJobEvents, updateJob } from "@/lib/jobs-api";

const props = defineProps<{ job: JobRecord }>();
const emit = defineEmits<{
  close: [];
  updated: [job: JobRecord];
  deleted: [id: number];
}>();

const status = ref<JobStatus>(props.job.status);
const applyChannel = ref<ApplyChannel | "">(
  props.job.apply_channel ?? inferDefaultChannel(props.job.source_portal),
);
const appliedCv = ref<CvVariant | "">(
  props.job.applied_cv ?? props.job.recommended_cv ?? "",
);
const appliedSalary = ref(
  props.job.applied_salary ?? props.job.target_salary ?? "",
);
const nextAction = ref(props.job.next_action ?? "");
const nextActionDate = ref(props.job.next_action_date ?? "");
const notes = ref(props.job.notes ?? "");
const eventNote = ref("");

const events = ref<StatusEventRecord[]>([]);
const loadingEvents = ref(true);
const saving = ref(false);
const deleting = ref(false);
const error = ref<string | null>(null);

const breakdownItems = computed(() => {
  const b = props.job.score_breakdown;
  if (!b) return [];
  return [
    { label: "W", val: b.w, max: 40 },
    { label: "T", val: b.t, max: 25 },
    { label: "L", val: b.l, max: 15 },
    { label: "N", val: b.n, max: 10 },
    { label: "D", val: b.d, max: 10 },
  ];
});

async function loadEvents(jobId: number) {
  loadingEvents.value = true;
  try {
    events.value = await fetchJobEvents(jobId);
  } catch {
    events.value = [];
  } finally {
    loadingEvents.value = false;
  }
}

watch(
  () => props.job.id,
  (id) => {
    status.value = props.job.status;
    applyChannel.value =
      props.job.apply_channel ?? inferDefaultChannel(props.job.source_portal);
    appliedCv.value = props.job.applied_cv ?? props.job.recommended_cv ?? "";
    appliedSalary.value =
      props.job.applied_salary ?? props.job.target_salary ?? "";
    nextAction.value = props.job.next_action ?? "";
    nextActionDate.value = props.job.next_action_date ?? "";
    notes.value = props.job.notes ?? "";
    eventNote.value = "";
    error.value = null;
    void loadEvents(id);
  },
  { immediate: true },
);

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") emit("close");
}

onMounted(() => window.addEventListener("keydown", onKey));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));

async function handleSave() {
  saving.value = true;
  error.value = null;
  try {
    const { job: updated, event } = await updateJob(props.job, {
      status: status.value,
      apply_channel: applyChannel.value || null,
      applied_cv: appliedCv.value || null,
      applied_salary: appliedSalary.value || null,
      next_action: nextAction.value || null,
      next_action_date: nextActionDate.value || null,
      notes: notes.value || null,
      event_note: eventNote.value || null,
    });
    emit("updated", updated);
    if (event) {
      events.value = [event, ...events.value];
    }
    eventNote.value = "";
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Gagal menyimpan";
  } finally {
    saving.value = false;
  }
}

async function handleDelete() {
  const ok = window.confirm(
    `Hapus "${props.job.title} - ${props.job.company}" dari tracker secara permanen?`,
  );
  if (!ok) return;
  deleting.value = true;
  error.value = null;
  try {
    await deleteJob(props.job.id);
    emit("deleted", props.job.id);
    emit("close");
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Gagal menghapus";
    deleting.value = false;
  }
}
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end bg-black/70 backdrop-blur-xs"
    role="dialog"
    aria-modal="true"
    :aria-label="`Detail ${job.title}`"
    @click.self="emit('close')"
  >
    <div
      class="w-full md:w-[500px] max-h-[92dvh] md:max-h-none bg-slate-900 border-t md:border-t-0 md:border-l border-slate-800 rounded-t-2xl md:rounded-none flex flex-col overflow-hidden shadow-2xl"
    >
      <!-- Header -->
      <div
        class="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-slate-800 bg-slate-900/95"
      >
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-1.5 mb-1">
            <span
              v-if="job.score !== null"
              class="inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold"
              :class="tierBadgeClass(job.tier)"
            >
              {{ job.score }} · {{ job.tier }}
            </span>
            <span
              class="inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium"
              :class="statusBadgeClass(job.status)"
            >
              {{ job.status }}
            </span>
            <span
              v-if="job.recommended_cv"
              class="inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-mono"
              :class="cvBadgeClass(job.recommended_cv)"
            >
              CV {{ job.recommended_cv }}
            </span>
          </div>
          <h2 class="text-base font-semibold text-white leading-snug break-words">
            {{ job.title }}
          </h2>
          <p class="text-xs text-slate-400 mt-0.5">
            {{ job.company }} · {{ job.source_portal }} · Scan
            {{ formatShortDate(job.scanned_date) }}
          </p>
        </div>
        <button
          type="button"
          aria-label="Tutup detail"
          class="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          @click="emit('close')"
        >
          <X class="h-5 w-5" />
        </button>
      </div>

      <!-- Body -->
      <div class="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        <!-- Quick Meta -->
        <div
          class="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2.5 text-xs"
        >
          <div
            v-if="
              job.location ||
              job.work_mode !== 'Unknown' ||
              job.employment_type !== 'Unknown'
            "
            class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-300"
          >
            <span v-if="job.location" class="inline-flex items-center gap-1">
              <MapPin class="h-3.5 w-3.5 text-slate-500" />
              {{ job.location }}
            </span>
            <span v-if="job.work_mode !== 'Unknown'" class="text-slate-400">
              {{ job.work_mode }}
            </span>
            <span
              v-if="job.employment_type !== 'Unknown'"
              class="text-slate-400"
            >
              {{ job.employment_type }}
            </span>
          </div>

          <div
            v-if="job.listed_salary || job.target_salary"
            class="flex flex-wrap gap-x-4 gap-y-1 text-slate-300"
          >
            <span v-if="job.listed_salary">
              Gaji JD: <strong class="text-white">{{ job.listed_salary }}</strong>
            </span>
            <span v-if="job.target_salary">
              Target:
              <strong class="text-emerald-300">{{ job.target_salary }}</strong>
            </span>
          </div>

          <div v-if="job.labels.length > 0" class="flex flex-wrap gap-1.5">
            <span
              v-for="lbl in job.labels"
              :key="lbl"
              class="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300"
            >
              {{ lbl }}
            </span>
          </div>

          <div
            v-if="breakdownItems.length > 0"
            class="grid grid-cols-5 gap-1.5 pt-1 text-center font-mono text-[11px]"
          >
            <div
              v-for="item in breakdownItems"
              :key="item.label"
              class="rounded-lg bg-slate-900 border border-slate-800 py-1"
            >
              <div class="text-slate-500">{{ item.label }}</div>
              <div class="text-slate-200 font-semibold">
                {{ item.val ?? "-" }}/{{ item.max }}
              </div>
            </div>
          </div>

          <p
            v-if="job.summary_reason"
            class="text-slate-300 leading-relaxed pt-1 border-t border-slate-800/80"
          >
            {{ job.summary_reason }}
          </p>

          <div
            v-if="job.recommended_projects.length > 0"
            class="pt-1 border-t border-slate-800/80"
          >
            <div class="text-slate-500 mb-1">Proyek direkomendasikan:</div>
            <ul class="list-disc list-inside space-y-0.5 text-slate-300">
              <li v-for="p in job.recommended_projects" :key="p">{{ p }}</li>
            </ul>
          </div>

          <a
            v-if="isHttpUrl(job.url)"
            :href="job.url"
            target="_blank"
            rel="noopener noreferrer"
            class="inline-flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 font-medium pt-1"
          >
            <ExternalLink class="h-3.5 w-3.5" />
            Buka Halaman Lowongan
          </a>
        </div>

        <!-- Form Update -->
        <form class="space-y-3.5" @submit.prevent="handleSave">
          <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Update Progress &amp; Lamaran
          </h3>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs text-slate-400 mb-1">Stage / Status</label>
              <select
                v-model="status"
                class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                <option v-for="s in JOB_STATUSES" :key="s" :value="s">
                  {{ s }}
                </option>
              </select>
            </div>

            <div>
              <label class="block text-xs text-slate-400 mb-1">Channel Apply</label>
              <select
                v-model="applyChannel"
                class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="">- Belum dipilih -</option>
                <option v-for="c in APPLY_CHANNELS" :key="c" :value="c">
                  {{ c }}
                </option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs text-slate-400 mb-1">CV Dipakai</label>
              <select
                v-model="appliedCv"
                class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="">- Pilih CV -</option>
                <option v-for="cv in CV_VARIANTS" :key="cv" :value="cv">
                  {{ cv }}
                </option>
              </select>
            </div>

            <div>
              <label class="block text-xs text-slate-400 mb-1">Gaji Dipasang</label>
              <input
                v-model="appliedSalary"
                type="text"
                placeholder="mis. Rp 7 jt"
                class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs text-slate-400 mb-1">Next Action</label>
              <input
                v-model="nextAction"
                type="text"
                placeholder="mis. Interview HR / Follow up"
                class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label class="block text-xs text-slate-400 mb-1">
                Tanggal Next Action
              </label>
              <input
                v-model="nextActionDate"
                type="date"
                class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label class="block text-xs text-slate-400 mb-1">
              Log Update Baru (masuk ke Timeline)
            </label>
            <input
              v-model="eventNote"
              type="text"
              placeholder="mis. HR WA jadwal interview Jumat 10:00"
              class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label class="block text-xs text-slate-400 mb-1">Catatan Umum</label>
            <textarea
              v-model="notes"
              rows="3"
              placeholder="Catatan gaji, kontak rekruter, syarat khusus..."
              class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div
            v-if="error"
            class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
          >
            {{ error }}
          </div>

          <div class="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              :disabled="deleting || saving"
              class="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 px-3 py-2.5 text-xs font-medium text-rose-300 hover:bg-rose-500/10 disabled:opacity-50 cursor-pointer"
              @click="handleDelete"
            >
              <Trash2 class="h-4 w-4" />
              Hapus
            </button>

            <button
              type="submit"
              :disabled="saving"
              class="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
              <Save v-else class="h-4 w-4" />
              Simpan Perubahan
            </button>
          </div>
        </form>

        <!-- Timeline -->
        <div class="pt-2 border-t border-slate-800 space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Riwayat Progress (Timeline)
            </h3>
            <span
              v-if="job.applied_at"
              class="inline-flex items-center gap-1 text-[11px] text-slate-400"
            >
              <Calendar class="h-3 w-3" />
              Apply {{ formatShortDate(job.applied_at) }}
            </span>
          </div>

          <div
            v-if="loadingEvents"
            class="flex items-center gap-2 text-xs text-slate-400 py-2"
          >
            <Loader2 class="h-3.5 w-3.5 animate-spin" />
            Memuat riwayat...
          </div>
          <p v-else-if="events.length === 0" class="text-xs text-slate-500">
            Belum ada riwayat perubahan status.
          </p>
          <ol v-else class="space-y-2.5 border-l border-slate-800 pl-3.5 ml-1">
            <li v-for="ev in events" :key="ev.id" class="relative text-xs">
              <span
                class="absolute -left-[19px] top-1.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-4 ring-slate-900"
              />
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="font-medium text-slate-200">
                  {{
                    ev.from_status
                      ? `${ev.from_status} -> ${ev.to_status}`
                      : ev.to_status
                  }}
                </span>
                <span
                  class="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-400"
                >
                  {{ ev.actor }}
                </span>
              </div>
              <p v-if="ev.note" class="text-slate-300 mt-0.5 leading-snug">
                {{ ev.note }}
              </p>
              <div
                class="inline-flex items-center gap-1 text-[11px] text-slate-500 mt-0.5"
              >
                <Clock class="h-3 w-3" />
                {{ formatDateTime(ev.occurred_at) }}
              </div>
            </li>
          </ol>
        </div>
      </div>
    </div>
  </div>
</template>
