import fs from "node:fs";
import path from "node:path";

const VALID_PORTALS = new Set([
  "Jobstreet",
  "Glints",
  "LinkedIn",
  "LinkedIn Post",
  "Manual",
  "Other",
]);

const VALID_CVS = new Set(["AE", "DE", "DS", "DA"]);
const VALID_STATUSES = new Set([
  "Scanned",
  "Shortlisted",
  "Drafted-GForm",
  "Skipped",
  "Applied",
  "Screening",
  "Assessment",
  "Interview",
  "Offer",
  "Accepted",
  "Rejected",
  "Ghosted",
  "Withdrawn",
]);

export function loadLocalEnv(dashboardDir) {
  const candidates = [".env.local", ".env"];
  for (const name of candidates) {
    const filePath = path.join(dashboardDir, name);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
}

export function normalizeUrl(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return trimmed;
  try {
    const parsed = new URL(trimmed);
    for (const p of ["utm_source", "utm_medium", "utm_campaign", "refId", "trackingId"]) {
      parsed.searchParams.delete(p);
    }
    parsed.hash = "";
    const out = parsed.toString();
    return out.endsWith("/") && parsed.pathname !== "/" ? out.slice(0, -1) : out;
  } catch {
    return trimmed;
  }
}

function parseScoreAndTier(raw) {
  const text = raw.trim();
  const match = text.match(/(\d{1,3})\s*\((Apply|Layak|Stretch|Manual)\)/i);
  if (match) {
    const score = Number(match[1]);
    const tierRaw = match[2].toLowerCase();
    const tier =
      tierRaw === "apply"
        ? "Apply"
        : tierRaw === "layak"
          ? "Layak"
          : tierRaw === "stretch"
            ? "Stretch"
            : "Manual";
    return { score: Number.isFinite(score) ? score : null, tier };
  }
  const numOnly = text.match(/\b(\d{1,3})\b/);
  const score = numOnly ? Number(numOnly[1]) : null;
  const tier =
    score === null ? "Manual" : score >= 75 ? "Apply" : score >= 60 ? "Layak" : "Stretch";
  return { score, tier };
}

function extractLabels(notes) {
  const labels = [];
  const lower = notes.toLowerCase();
  if (lower.includes("searah")) labels.push("Searah");
  if (lower.includes("menjauh")) labels.push("Menjauh");
  if (lower.includes("keyakinan rendah")) labels.push("Keyakinan rendah");
  if (lower.includes("cek dulu")) labels.push("Cek dulu");
  if (lower.includes("di bawah umk")) labels.push("Di bawah UMK");
  return labels;
}

function extractWorkMode(notes) {
  const lower = notes.toLowerCase();
  if (lower.includes("hybrid")) return "Hybrid";
  if (lower.includes("remote")) return "Remote";
  if (lower.includes("on-site") || lower.includes("wfo")) return "On-site";
  return "Unknown";
}

function extractEmploymentType(notes) {
  const lower = notes.toLowerCase();
  if (lower.includes("kontrak") || lower.includes("contract")) return "Contract";
  if (lower.includes("paruh waktu") || lower.includes("part-time")) return "Part-time";
  if (lower.includes("full-time") || lower.includes("permanent")) return "Full-time";
  return "Unknown";
}

function extractSalaryField(notes, regex) {
  const m = notes.match(regex);
  return m ? m[1].trim() : null;
}

function inferApplyChannel(portal, notes, status) {
  if (status === "Drafted-GForm") return "Google Form";
  if (status !== "Applied") return null;
  const lower = notes.toLowerCase();
  if (lower.includes("via glints")) return "Glints";
  if (lower.includes("via jobstreet")) return "Jobstreet";
  if (lower.includes("gmail") || lower.includes("via email")) return "Email Gmail";
  if (lower.includes("g-form") || lower.includes("google form")) return "Google Form";
  if (lower.includes("linkedin dm")) return "LinkedIn DM";
  if (lower.includes("easy apply")) return "LinkedIn Easy Apply";
  if (portal === "Jobstreet") return "Jobstreet";
  if (portal === "Glints") return "Glints";
  return "Career Website";
}

/**
 * Parse tabel markdown E:\INFO\Antigravity-CV\job-tracker.md menjadi array payload siap kirim ke /api/agent/scan
 */
export function parseJobTrackerMarkdown(markdownText) {
  const rows = [];
  const lines = markdownText.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line.startsWith("|")) continue;
    const cells = line
      .slice(1, line.endsWith("|") ? -1 : undefined)
      .split("|")
      .map((c) => c.trim());

    if (cells.length < 8) continue;
    // Skip header & separator
    if (cells[0] === "Tanggal" || /^[-:\s]+$/.test(cells[0])) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cells[0])) continue;

    const [
      scannedDate,
      rawPortal,
      rawUrl,
      rawTitle,
      rawCompany,
      rawScoreTier,
      rawCv,
      rawStatus,
      rawNotes = "",
    ] = cells;

    const source_portal = VALID_PORTALS.has(rawPortal) ? rawPortal : "Other";
    const url = normalizeUrl(rawUrl);
    const title = rawTitle.replace(/\s+/g, " ").trim();
    const company = rawCompany.replace(/\s+/g, " ").trim();
    if (!url || !title || !company) continue;

    const { score, tier } = parseScoreAndTier(rawScoreTier);
    const recommended_cv = VALID_CVS.has(rawCv.toUpperCase())
      ? rawCv.toUpperCase()
      : null;
    const status = VALID_STATUSES.has(rawStatus) ? rawStatus : "Scanned";
    const notes = rawNotes || null;

    const salaryPattern =
      "((?:Rp|USD)\\s*[\\d.,]+(?:\\s*-\\s*[\\d.,]+)?(?:\\s*(?:jt|juta|rb|ribu|million|\\/[a-zA-Z]+))?)";
    const listed_salary = extractSalaryField(
      rawNotes,
      new RegExp(`listed\\s+${salaryPattern}`, "i"),
    );
    const target_salary = extractSalaryField(
      rawNotes,
      new RegExp(`pasang\\s+${salaryPattern}`, "i"),
    );
    const applied_salary =
      status === "Applied"
        ? extractSalaryField(rawNotes, new RegExp(`gaji\\s+${salaryPattern}`, "i")) ??
          target_salary
        : null;

    const apply_channel = inferApplyChannel(source_portal, rawNotes, status);

    rows.push({
      scanned_date: scannedDate,
      source_portal,
      url,
      title,
      company,
      location: null,
      work_mode: extractWorkMode(rawNotes),
      employment_type: extractEmploymentType(rawNotes),
      score,
      tier,
      labels: extractLabels(rawNotes),
      recommended_cv,
      recommended_projects: [],
      listed_salary,
      target_salary,
      summary_reason: null,
      status,
      apply_channel,
      applied_cv: status === "Applied" ? recommended_cv : null,
      applied_salary,
      applied_at: status === "Applied" ? `${scannedDate}T10:00:00+07:00` : null,
      next_action: null,
      next_action_date: null,
      notes,
    });
  }

  return rows;
}
