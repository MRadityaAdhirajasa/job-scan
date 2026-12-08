export const SOURCE_PORTALS = [
  "Jobstreet",
  "Glints",
  "LinkedIn",
  "LinkedIn Post",
  "Manual",
  "Other",
] as const;

export type SourcePortal = (typeof SOURCE_PORTALS)[number];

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

export type ApplyChannel = (typeof APPLY_CHANNELS)[number];

export const CV_VARIANTS = ["AE", "DE", "DS", "DA"] as const;
export type CvVariant = (typeof CV_VARIANTS)[number];

export const TIERS = ["Apply", "Layak", "Stretch", "Manual"] as const;
export type JobTier = (typeof TIERS)[number];

export const WORK_MODES = ["On-site", "Hybrid", "Remote", "Unknown"] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const EMPLOYMENT_TYPES = [
  "Full-time",
  "Contract",
  "Part-time",
  "Unknown",
] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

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

export type JobStatus = (typeof JOB_STATUSES)[number];

export const PIPELINE_STAGES: readonly JobStatus[] = [
  "Drafted-GForm",
  "Applied",
  "Screening",
  "Assessment",
  "Interview",
  "Offer",
];

export const TERMINAL_STATUSES: readonly JobStatus[] = [
  "Accepted",
  "Rejected",
  "Ghosted",
  "Withdrawn",
];

export const APPLIED_TAB_STATUSES: readonly JobStatus[] = [
  ...PIPELINE_STAGES,
  ...TERMINAL_STATUSES,
];

export const ACTIVE_PROGRESS_STATUSES: readonly JobStatus[] = [
  "Screening",
  "Assessment",
  "Interview",
  "Offer",
  "Accepted",
];

export const POST_APPLY_STATUSES = new Set<JobStatus>([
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

export const STALE_APPLIED_DAYS = 14;

export interface ScoreBreakdown {
  w?: number;
  t?: number;
  l?: number;
  n?: number;
  d?: number;
}

export interface JobRecord {
  id: number;
  scan_run_id: number | null;
  scanned_date: string;
  source_portal: SourcePortal;
  url: string;
  title: string;
  company: string;
  location: string | null;
  work_mode: WorkMode;
  employment_type: EmploymentType;
  score: number | null;
  score_breakdown: ScoreBreakdown | null;
  tier: JobTier;
  labels: string[];
  recommended_cv: CvVariant | null;
  recommended_projects: string[];
  listed_salary: string | null;
  target_salary: string | null;
  summary_reason: string | null;
  status: JobStatus;
  apply_channel: ApplyChannel | null;
  applied_cv: CvVariant | null;
  applied_salary: string | null;
  applied_at: string | null;
  next_action: string | null;
  next_action_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface StatusEventRecord {
  id: number;
  job_id: number;
  from_status: JobStatus | null;
  to_status: JobStatus;
  actor: "job-scan" | "job-apply" | "user";
  note: string | null;
  occurred_at: string;
}

export interface ScanRunRecord {
  id: number;
  run_date: string;
  scan_window: "24h" | "7d" | "manual";
  portals_scanned: string[];
  total_found: number;
  gate_rejected_summary: Record<string, number>;
  notes: string | null;
  created_at: string;
}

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

export function isHttpUrl(url: string): boolean {
  return url.startsWith("http://") || url.startsWith("https://");
}

export function daysSince(
  isoOrDate: string | null | undefined,
  now = new Date(),
): number | null {
  if (!isoOrDate) return null;
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return Math.max(0, Math.floor((now.getTime() - parsed.getTime()) / 86_400_000));
}

export function todayJakartaIso(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function inferDefaultChannel(portal: SourcePortal): ApplyChannel {
  switch (portal) {
    case "Jobstreet":
      return "Jobstreet";
    case "Glints":
      return "Glints";
    case "LinkedIn":
      return "LinkedIn Easy Apply";
    case "LinkedIn Post":
      return "Email Gmail";
    default:
      return "Career Website";
  }
}
