<script setup lang="ts">
import { computed } from "vue";
import {
  STALE_APPLIED_DAYS,
  daysSince,
  inferDefaultChannel,
  type JobRecord,
} from "@/lib/constants";
import { cvBadgeClass, formatShortDate } from "@/lib/badges";

const props = defineProps<{ job: JobRecord }>();
const emit = defineEmits<{ select: [job: JobRecord] }>();

const channel = computed(
  () => props.job.apply_channel ?? inferDefaultChannel(props.job.source_portal),
);
const cv = computed(() => props.job.applied_cv ?? props.job.recommended_cv);
const age = computed(() => daysSince(props.job.applied_at ?? props.job.updated_at));
const isStale = computed(
  () =>
    props.job.status === "Applied" &&
    age.value !== null &&
    age.value >= STALE_APPLIED_DAYS,
);
</script>

<template>
  <button
    type="button"
    class="w-full text-left rounded-xl border border-slate-800 bg-slate-950/80 p-3 space-y-1.5 hover:border-slate-700 transition cursor-pointer"
    @click="emit('select', job)"
  >
    <div class="text-xs font-semibold text-white leading-snug line-clamp-2">
      {{ job.title }}
    </div>
    <div class="text-[11px] text-slate-400 truncate">{{ job.company }}</div>
    <div class="flex flex-wrap items-center gap-1 pt-0.5 text-[10px]">
      <span class="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300">
        {{ channel }}
      </span>
      <span
        v-if="cv"
        class="rounded border px-1.5 py-0.5 font-mono"
        :class="cvBadgeClass(cv)"
      >
        {{ cv }}
      </span>
      <span
        v-if="age !== null"
        :class="isStale ? 'text-amber-400 font-semibold' : 'text-slate-500'"
      >
        {{ age }}h
      </span>
    </div>
    <div
      v-if="job.next_action"
      class="text-[10px] text-sky-300 truncate pt-1 border-t border-slate-800/80"
    >
      {{ job.next_action }}
      <template v-if="job.next_action_date">
        ({{ formatShortDate(job.next_action_date) }})
      </template>
    </div>
  </button>
</template>
