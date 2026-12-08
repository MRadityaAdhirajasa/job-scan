<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import type { Session } from "@supabase/supabase-js";
import { Loader2 } from "@lucide/vue";
import DashboardView from "@/components/DashboardView.vue";
import LoginView from "@/components/LoginView.vue";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

const session = ref<Session | null>(null);
const authReady = ref(!isSupabaseConfigured);
let unsubscribe: (() => void) | null = null;

onMounted(async () => {
  if (!supabase) return;
  const { data } = await supabase.auth.getSession();
  session.value = data.session;
  authReady.value = true;

  const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
    session.value = next;
  });
  unsubscribe = () => listener.subscription.unsubscribe();
});

onBeforeUnmount(() => {
  unsubscribe?.();
});
</script>

<template>
  <!-- Belum ada env Supabase -->
  <main
    v-if="!isSupabaseConfigured"
    class="min-h-dvh flex items-center justify-center bg-slate-950 text-slate-100 p-4"
  >
    <div
      class="max-w-lg w-full rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-4"
    >
      <h1 class="text-lg font-semibold text-white">Setup Supabase Belum Diisi</h1>
      <p class="text-sm text-slate-300 leading-relaxed">
        Salin <code class="text-emerald-300">.env.example</code> menjadi
        <code class="text-emerald-300">.env</code>, isi key project Supabase Anda,
        lalu jalankan <code class="text-emerald-300">supabase/schema.sql</code> di
        Supabase SQL Editor.
      </p>
    </div>
  </main>

  <!-- Loading session awal -->
  <main
    v-else-if="!authReady"
    class="min-h-dvh flex items-center justify-center bg-slate-950 text-slate-400 gap-2 text-sm"
  >
    <Loader2 class="h-4 w-4 animate-spin text-emerald-400" />
    Memeriksa sesi...
  </main>

  <!-- Belum login -->
  <LoginView v-else-if="!session" />

  <!-- Sudah login -->
  <DashboardView v-else :user-email="session.user.email ?? ''" />
</template>
