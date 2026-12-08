import { z } from "zod";

export const SOURCE_PORTALS = [
  "Jobstreet",
  "Glints",
  "LinkedIn",
  "LinkedIn Post",
  "Manual",
  "Other",
] as const;

export const APPLY_CHANNELS = [
  "Jobstreet",
  "Glints",
  "Email Gmail",
  "Google Form",
  "LinkedIn Easy Apply",
  "Career Website",
  "LinkedIn DM",
  "Other",
] as const;

export const CV_VARIANTS = ["AE", "DE", "DS", "DA"] as const;
export const TIERS = ["Apply", "Layak", "Stretch", "Manual"] as const;
export const WORK_MODES = ["On-site", "Hybrid", "Remote", "Unknown"] as const;
export const EMPLOYMENT_TYPES = [
  "Full-time",
  "Contract",
  "Part-time",
  "Unknown",
] as const;
export const JOB_STATUSES = [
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
] as const;

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const optionalNullableText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v === "" ? null : v ?? null));

const scoreBreakdownSchema = z
  .object({
    w: z.number().min(0).max(40).optional(),
    t: z.number().min(0).max(25).optional(),
    l: z.number().min(0).max(15).optional(),
    n: z.number().min(0).max(10).optional(),
    d: z.number().min(0).max(10).optional(),
  })
  .optional()
  .nullable();

const agentScanItemSchema = z.object({
  scanned_date: z.string().regex(isoDateRegex).optional(),
  source_portal: z.enum(SOURCE_PORTALS).default("Other"),
  url: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .refine(
      (v) => v.startsWith("http://") || v.startsWith("https://") || v.startsWith("manual://"),
      "URL harus diawali http://, https://, atau manual://",
    ),
  title: z.string().trim().min(1).max(200),
  company: z.string().trim().min(1).max(200),
  location: optionalNullableText(160),
  work_mode: z.enum(WORK_MODES).default("Unknown"),
  employment_type: z.enum(EMPLOYMENT_TYPES).default("Unknown"),
  score: z.number().int().min(0).max(100).optional().nullable(),
  score_breakdown: scoreBreakdownSchema,
  tier: z.enum(TIERS).default("Manual"),
  labels: z.array(z.string().trim().min(1).max(60)).max(15).default([]),
  recommended_cv: z.enum(CV_VARIANTS).optional().nullable(),
  recommended_projects: z.array(z.string().trim().min(1).max(120)).max(8).default([]),
  listed_salary: optionalNullableText(120),
  target_salary: optionalNullableText(120),
  summary_reason: optionalNullableText(1000),
  status: z.enum(JOB_STATUSES).default("Scanned"),
  apply_channel: z.enum(APPLY_CHANNELS).optional().nullable(),
  applied_cv: z.enum(CV_VARIANTS).optional().nullable(),
  applied_salary: optionalNullableText(120),
  applied_at: z.string().datetime({ offset: true }).optional().nullable(),
  next_action: optionalNullableText(200),
  next_action_date: z
    .string()
    .regex(isoDateRegex)
    .optional()
    .nullable()
    .or(z.literal("").transform(() => null)),
  notes: optionalNullableText(2000),
});

export const agentScanBatchSchema = z.object({
  run_date: z.string().regex(isoDateRegex).optional(),
  scan_window: z.enum(["24h", "7d", "manual"]).default("24h"),
  portals_scanned: z.array(z.string().trim().min(1).max(40)).default([]),
  gate_rejected_summary: z.record(z.string(), z.number().int().min(0)).default({}),
  notes: optionalNullableText(1000),
  create_run: z.boolean().default(true),
  jobs: z.array(agentScanItemSchema).min(1).max(200),
});

export const agentApplySchema = z
  .object({
    id: z.number().int().positive().optional(),
    url: z.string().trim().min(1).max(1000).optional(),
    title: z.string().trim().min(1).max(200).optional(),
    company: z.string().trim().min(1).max(200).optional(),
    source_portal: z.enum(SOURCE_PORTALS).optional(),
    status: z.enum(["Applied", "Drafted-GForm", "Skipped"]).default("Applied"),
    apply_channel: z.enum(APPLY_CHANNELS),
    applied_cv: z.enum(CV_VARIANTS).optional().nullable(),
    applied_salary: optionalNullableText(120),
    applied_at: z.string().datetime({ offset: true }).optional().nullable(),
    notes: optionalNullableText(2000),
    event_note: optionalNullableText(1000),
  })
  .refine((v) => Boolean(v.id || v.url), {
    message: "Wajib menyertakan id atau url lowongan",
  });

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  try {
    const parsed = new URL(trimmed);
    for (const p of ["utm_source", "utm_medium", "utm_campaign", "refId", "trackingId"]) {
      parsed.searchParams.delete(p);
    }
    parsed.hash = "";
    const cleaned = parsed.toString();
    return cleaned.endsWith("/") && parsed.pathname !== "/"
      ? cleaned.slice(0, -1)
      : cleaned;
  } catch {
    return trimmed;
  }
}

export function normalizeTitle(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

export function todayJakartaIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
