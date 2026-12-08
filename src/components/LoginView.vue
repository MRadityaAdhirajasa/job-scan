<script setup lang="ts">
import { ref } from "vue";
import { Briefcase, Loader2, Lock, Mail } from "@lucide/vue";
import { getSupabase } from "@/lib/supabase";

const email = ref("radityaadhirajasaa@gmail.com");
const password = ref("");
const error = ref<string | null>(null);
const loading = ref(false);

async function handleSubmit() {
  error.value = null;
  loading.value = true;
  try {
    const { error: authError } = await getSupabase().auth.signInWithPassword({
      email: email.value.trim(),
      password: password.value,
    });
    if (authError) {
      error.value =
        "Email atau password salah. Pastikan akun sudah dibuat di Supabase Auth.";
      loading.value = false;
    }
  } catch (err) {
    error.value =
      err instanceof Error ? err.message : "Gagal terhubung ke Supabase.";
    loading.value = false;
  }
}
</script>

<template>
  <main
    class="min-h-dvh flex items-center justify-center bg-slate-950 text-slate-100 px-4 py-8"
  >
    <div
      class="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl"
    >
      <div class="flex items-center gap-3 mb-6">
        <div
          class="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
        >
          <Briefcase class="h-5 w-5" />
        </div>
        <div>
          <h1 class="text-lg font-semibold tracking-tight text-white">
            Job Tracker
          </h1>
          <p class="text-xs text-slate-400">Scan Harian &amp; Progress Lamaran</p>
        </div>
      </div>

      <form class="space-y-4" @submit.prevent="handleSubmit">
        <div>
          <label
            for="email"
            class="block text-xs font-medium text-slate-300 mb-1.5"
          >
            Email
          </label>
          <div class="relative">
            <Mail
              class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500"
            />
            <input
              id="email"
              v-model="email"
              type="email"
              required
              autocomplete="email"
              class="w-full rounded-xl border border-slate-700 bg-slate-950 pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div>
          <label
            for="password"
            class="block text-xs font-medium text-slate-300 mb-1.5"
          >
            Password
          </label>
          <div class="relative">
            <Lock
              class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500"
            />
            <input
              id="password"
              v-model="password"
              type="password"
              required
              autocomplete="current-password"
              placeholder="Masukkan password akun"
              class="w-full rounded-xl border border-slate-700 bg-slate-950 pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div
          v-if="error"
          role="alert"
          class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
        >
          {{ error }}
        </div>

        <button
          type="submit"
          :disabled="loading"
          class="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
        >
          <Loader2 v-if="loading" class="h-4 w-4 animate-spin" />
          {{ loading ? "Masuk..." : "Masuk Dashboard" }}
        </button>
      </form>

      <p class="mt-5 text-center text-[11px] text-slate-500">
        Akses privat 1 akun. Login cukup sekali di browser HP.
      </p>
    </div>
  </main>
</template>
