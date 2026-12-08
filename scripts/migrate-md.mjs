import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnv, parseJobTrackerMarkdown } from "./tracker-parser.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dashboardDir = path.resolve(__dirname, "..");
const defaultMdPath = path.resolve(dashboardDir, "..", "job-tracker.md");

loadLocalEnv(dashboardDir);

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const fileFlagIdx = args.indexOf("--file");
const mdPath =
  fileFlagIdx !== -1 && args[fileFlagIdx + 1]
    ? path.resolve(args[fileFlagIdx + 1])
    : defaultMdPath;

if (!fs.existsSync(mdPath)) {
  console.error(`File tidak ditemukan: ${mdPath}`);
  process.exit(1);
}

const content = fs.readFileSync(mdPath, "utf8");
const jobs = parseJobTrackerMarkdown(content);

console.log(`Terbaca ${jobs.length} baris valid dari ${mdPath}`);
const byStatus = jobs.reduce((acc, j) => {
  acc[j.status] = (acc[j.status] ?? 0) + 1;
  return acc;
}, {});
console.log("Ringkasan status:", byStatus);

if (dryRun) {
  console.log("Mode --dry-run aktif. Contoh 3 entri pertama:");
  console.log(JSON.stringify(jobs.slice(0, 3), null, 2));
  process.exit(0);
}

const apiUrl = (process.env.DASHBOARD_API_URL ?? "").replace(/\/$/, "");
const apiKey = process.env.AGENT_API_KEY ?? "";

if (!apiUrl || !apiKey) {
  console.error(
    "DASHBOARD_API_URL atau AGENT_API_KEY belum diisi di dashboard/.env.local.",
  );
  process.exit(1);
}

const chunkSize = 50;
let totalInserted = 0;
let totalSkipped = 0;

for (let i = 0; i < jobs.length; i += chunkSize) {
  const chunk = jobs.slice(i, i + chunkSize);
  const res = await fetch(`${apiUrl}/api/agent/scan`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      scan_window: "manual",
      create_run: false,
      notes: "Migrasi historis dari job-tracker.md",
      jobs: chunk,
    }),
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`Gagal mengirim batch ${i + 1}-${i + chunk.length}:`, res.status, payload);
    process.exit(1);
  }
  totalInserted += payload.inserted ?? 0;
  totalSkipped += payload.skipped_duplicates ?? 0;
}

console.log(
  `Migrasi selesai! Masuk baru: ${totalInserted}, dilewati (sudah ada): ${totalSkipped}.`,
);
