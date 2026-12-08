import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  // Terima prefix VITE_ maupun NEXT_PUBLIC_ agar env var Vercel/lokal tidak perlu diubah.
  // Secret server-only (SUPABASE_SERVICE_ROLE_KEY, AGENT_API_KEY) tidak pernah ikut ke bundle browser.
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
