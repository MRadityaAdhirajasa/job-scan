import type { CvVariant, JobStatus, JobTier } from "./constants";

export function tierBadgeClass(tier: JobTier): string {
  switch (tier) {
    case "Apply":
      return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
    case "Layak":
      return "bg-sky-500/15 text-sky-300 border-sky-500/30";
    case "Stretch":
      return "bg-amber-500/15 text-amber-300 border-amber-500/30";
    default:
      return "bg-slate-700/60 text-slate-300 border-slate-600";
  }
}

export function statusBadgeClass(status: JobStatus): string {
  switch (status) {
    case "Scanned":
      return "bg-slate-800 text-slate-300 border-slate-700";
    case "Shortlisted":
      return "bg-violet-500/15 text-violet-300 border-violet-500/30";
    case "Drafted-GForm":
      return "bg-amber-500/15 text-amber-300 border-amber-500/30";
    case "Skipped":
      return "bg-slate-900 text-slate-500 border-slate-800";
    case "Applied":
      return "bg-sky-500/15 text-sky-300 border-sky-500/30";
    case "Screening":
      return "bg-cyan-500/15 text-cyan-300 border-cyan-500/30";
    case "Assessment":
      return "bg-indigo-500/15 text-indigo-300 border-indigo-500/30";
    case "Interview":
      return "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30";
    case "Offer":
    case "Accepted":
      return "bg-emerald-500/20 text-emerald-300 border-emerald-500/40";
    case "Rejected":
      return "bg-rose-500/15 text-rose-300 border-rose-500/30";
    case "Ghosted":
      return "bg-orange-500/15 text-orange-300 border-orange-500/30";
    case "Withdrawn":
      return "bg-slate-800 text-slate-400 border-slate-700";
  }
}

export function cvBadgeClass(cv: CvVariant | null): string {
  switch (cv) {
    case "AE":
      return "bg-emerald-500/10 text-emerald-300 border-emerald-500/25";
    case "DE":
      return "bg-cyan-500/10 text-cyan-300 border-cyan-500/25";
    case "DS":
      return "bg-violet-500/10 text-violet-300 border-violet-500/25";
    case "DA":
      return "bg-amber-500/10 text-amber-300 border-amber-500/25";
    default:
      return "bg-slate-800 text-slate-400 border-slate-700";
  }
}

export function formatShortDate(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return "-";
  const d = new Date(
    isoOrDate.length === 10 ? `${isoOrDate}T00:00:00+07:00` : isoOrDate,
  );
  if (Number.isNaN(d.getTime())) return isoOrDate;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(d);
}
