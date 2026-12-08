import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadLocalEnv, parseJobTrackerMarkdown } from "./tracker-parser.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dashboardDir = path.resolve(__dirname, "..");
const trackerMdPath = path.resolve(dashboardDir, "..", "job-tracker.md");

loadLocalEnv(dashboardDir);

const apiUrl = (process.env.DASHBOARD_API_URL ?? "").replace(/\/$/, "");
const apiKey = process.env.AGENT_API_KEY ?? "";
const isConfigured = Boolean(apiUrl && apiKey && !apiKey.startsWith("REPLACE_"));

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    }
  }
  return flags;
}

function readLocalFallbackDedup() {
  if (!fs.existsSync(trackerMdPath)) return [];
  const rows = parseJobTrackerMarkdown(fs.readFileSync(trackerMdPath, "utf8"));
  return rows.map((r) => ({
    url: r.url,
    title: r.title,
    company: r.company,
    source_portal: r.source_portal,
    status: r.status,
    scanned_date: r.scanned_date,
  }));
}

async function cmdDedup() {
  if (!isConfigured) {
    const items = readLocalFallbackDedup();
    console.log(
      JSON.stringify({
        source: "local-fallback",
        warning: "DASHBOARD_API_URL / AGENT_API_KEY belum diisi di dashboard/.env.local",
        count: items.length,
        items,
      }),
    );
    return;
  }

  try {
    const res = await fetch(`${apiUrl}/api/agent/dedup`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    console.log(JSON.stringify({ source: "supabase-api", ...data }));
  } catch (err) {
    const items = readLocalFallbackDedup();
    console.log(
      JSON.stringify({
        source: "local-fallback",
        warning: `Gagal konek ke API (${err.message}), memakai job-tracker.md lokal`,
        count: items.length,
        items,
      }),
    );
  }
}

async function cmdPushScan(flags) {
  const filePath = flags.file;
  if (!filePath || !fs.existsSync(filePath)) {
    console.error("Gunakan: node scripts/job-sync.mjs push-scan --file <path.json>");
    process.exit(1);
  }
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));

  if (!isConfigured) {
    console.log(
      JSON.stringify({
        synced: false,
        reason: "DASHBOARD_API_URL / AGENT_API_KEY belum diisi (lewati sync cloud, lokal tetap aman)",
      }),
    );
    return;
  }

  try {
    const res = await fetch(`${apiUrl}/api/agent/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(raw),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${JSON.stringify(data)}`);
    }
    console.log(JSON.stringify({ synced: true, ...data }));
  } catch (err) {
    console.error(
      JSON.stringify({
        synced: false,
        error: err.message,
        hint: "Data lokal di job-tracker.md tetap aman; jalankan `node scripts/job-sync.mjs sync-md` saat online.",
      }),
    );
  }
}

async function cmdLogApply(flags) {
  if (!flags.id && !flags.url) {
    console.error(
      "Gunakan: node scripts/job-sync.mjs log-apply --url <url> [--title <title>] [--company <company>] --status Applied --channel Jobstreet --cv AE [--salary '...'] [--note '...']",
    );
    process.exit(1);
  }

  if (!isConfigured) {
    console.log(
      JSON.stringify({
        synced: false,
        reason: "DASHBOARD_API_URL / AGENT_API_KEY belum diisi (lewati sync cloud)",
      }),
    );
    return;
  }

  const payload = {
    ...(flags.id ? { id: Number(flags.id) } : {}),
    ...(flags.url ? { url: String(flags.url) } : {}),
    ...(flags.title ? { title: String(flags.title) } : {}),
    ...(flags.company ? { company: String(flags.company) } : {}),
    ...(flags.portal ? { source_portal: String(flags.portal) } : {}),
    status: String(flags.status ?? "Applied"),
    apply_channel: String(flags.channel ?? "Other"),
    ...(flags.cv ? { applied_cv: String(flags.cv).toUpperCase() } : {}),
    ...(flags.salary ? { applied_salary: String(flags.salary) } : {}),
    ...(flags.note ? { notes: String(flags.note), event_note: String(flags.note) } : {}),
  };

  try {
    const res = await fetch(`${apiUrl}/api/agent/apply`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${JSON.stringify(data)}`);
    }
    console.log(JSON.stringify({ synced: true, ...data }));
  } catch (err) {
    console.error(JSON.stringify({ synced: false, error: err.message }));
  }
}

async function cmdSyncMd() {
  if (!fs.existsSync(trackerMdPath)) {
    console.error(`File tidak ditemukan: ${trackerMdPath}`);
    process.exit(1);
  }
  const jobs = parseJobTrackerMarkdown(fs.readFileSync(trackerMdPath, "utf8"));
  if (!isConfigured) {
    console.log(
      JSON.stringify({
        synced: false,
        parsed: jobs.length,
        reason: "DASHBOARD_API_URL / AGENT_API_KEY belum diisi di dashboard/.env.local",
      }),
    );
    return;
  }

  let inserted = 0;
  let skipped = 0;
  for (let i = 0; i < jobs.length; i += 50) {
    const res = await fetch(`${apiUrl}/api/agent/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        scan_window: "manual",
        create_run: false,
        notes: "Sync otomatis dari job-tracker.md",
        jobs: jobs.slice(i, i + 50),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${JSON.stringify(data)}`);
    }
    inserted += data.inserted ?? 0;
    skipped += data.skipped_duplicates ?? 0;
  }
  console.log(JSON.stringify({ synced: true, total: jobs.length, inserted, skipped }));
}

const [command, ...rest] = process.argv.slice(2);
const flags = parseFlags(rest);

switch (command) {
  case "dedup":
    await cmdDedup();
    break;
  case "push-scan":
    await cmdPushScan(flags);
    break;
  case "log-apply":
    await cmdLogApply(flags);
    break;
  case "sync-md":
    await cmdSyncMd();
    break;
  default:
    console.log(`Job Sync CLI
Perintah:
  node scripts/job-sync.mjs dedup
  node scripts/job-sync.mjs push-scan --file <scan.json>
  node scripts/job-sync.mjs log-apply --url <url> --status Applied --channel Jobstreet --cv AE [--title ...] [--salary ...] [--note ...]
  node scripts/job-sync.mjs sync-md`);
}
