<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { Loader2, Plus, X } from "@lucide/vue";
import {
  APPLY_CHANNELS,
  CV_VARIANTS,
  JOB_STATUSES,
  SOURCE_PORTALS,
  type ApplyChannel,
  type CvVariant,
  type JobRecord,
  type JobStatus,
  type SourcePortal,
} from "@/lib/constants";
import { createManualJob } from "@/lib/jobs-api";

const emit = defineEmits<{
  close: [];
  created: [job: JobRecord];
}>();

const title = ref("");
const company = ref("");
const url = ref("");
const sourcePortal = ref<SourcePortal>("Manual");
const applyChannel = ref<ApplyChannel>("Career Website");
const appliedCv = ref<CvVariant>("AE");
const status = ref<JobStatus>("Applied");
const location = ref("Jakarta");
const appliedSalary = ref("");
const notes = ref("");
const saving = ref(false);
const error = ref<string | null>(null);

function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") emit("close");
}

onMounted(() => window.addEventListener("keydown", onKey));
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));

async function handleSubmit() {
  saving.value = true;
  error.value = null;
  try {
    const created = await createManualJob({
      title: title.value,
      company: company.value,
      url: url.value,
      source_portal: sourcePortal.value,
      apply_channel: applyChannel.value,
      applied_cv: appliedCv.value,
      status: status.value,
      location: location.value || null,
      applied_salary: appliedSalary.value || null,
      notes: notes.value || null,
    });
    emit("created", created);
    emit("close");
  } catch (err) {
    error.value = err instanceof Error ? err.message : "Gagal menyimpan";
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div
    class="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/70 backdrop-blur-xs md:p-4"
    role="dialog"
    aria-modal="true"
    aria-label="Tambah Lamaran Manual"
    @click.self="emit('close')"
  >
    <div
      class="w-full md:max-w-lg max-h-[92dvh] bg-slate-900 border-t md:border border-slate-800 rounded-t-2xl md:rounded-2xl flex flex-col overflow-hidden shadow-2xl"
    >
      <div
        class="flex items-center justify-between px-4 py-3.5 border-b border-slate-800"
      >
        <h2 class="text-base font-semibold text-white">Tambah Lamaran Manual</h2>
        <button
          type="button"
          aria-label="Tutup modal"
          class="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          @click="emit('close')"
        >
          <X class="h-5 w-5" />
        </button>
      </div>

      <form
        class="overflow-y-auto px-4 py-4 space-y-3.5"
        @submit.prevent="handleSubmit"
      >
        <div>
          <label class="block text-xs text-slate-400 mb-1">Posisi *</label>
          <input
            v-model="title"
            type="text"
            required
            placeholder="mis. AI Engineer / Data Analyst"
            class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div>
          <label class="block text-xs text-slate-400 mb-1">Perusahaan *</label>
          <input
            v-model="company"
            type="text"
            required
            placeholder="mis. PT Astra International Tbk"
            class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div>
          <label class="block text-xs text-slate-400 mb-1">
            Link Lowongan (opsional jika referral / walk-in)
          </label>
          <input
            v-model="url"
            type="url"
            placeholder="https://..."
            class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs text-slate-400 mb-1">Sumber Info</label>
            <select
              v-model="sourcePortal"
              class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
            >
              <option v-for="p in SOURCE_PORTALS" :key="p" :value="p">
                {{ p }}
              </option>
            </select>
          </div>

          <div>
            <label class="block text-xs text-slate-400 mb-1">Channel Apply</label>
            <select
              v-model="applyChannel"
              class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
            >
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
              <option v-for="cv in CV_VARIANTS" :key="cv" :value="cv">
                {{ cv }}
              </option>
            </select>
          </div>

          <div>
            <label class="block text-xs text-slate-400 mb-1">Status Awal</label>
            <select
              v-model="status"
              class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
            >
              <option v-for="s in JOB_STATUSES" :key="s" :value="s">
                {{ s }}
              </option>
            </select>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs text-slate-400 mb-1">Lokasi</label>
            <input
              v-model="location"
              type="text"
              placeholder="Jakarta / Remote"
              class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
            />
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

        <div>
          <label class="block text-xs text-slate-400 mb-1">Catatan</label>
          <textarea
            v-model="notes"
            rows="2"
            placeholder="Referral teman, nama rekruter, dll."
            class="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div
          v-if="error"
          class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
        >
          {{ error }}
        </div>

        <button
          type="submit"
          :disabled="saving"
          class="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
        >
          <Loader2 v-if="saving" class="h-4 w-4 animate-spin" />
          <Plus v-else class="h-4 w-4" />
          Simpan Lamaran
        </button>
      </form>
    </div>
  </div>
</template>
