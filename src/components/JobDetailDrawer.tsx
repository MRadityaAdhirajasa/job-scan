"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  Calendar,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Save,
  Trash2,
  X,
} from "lucide-react";
import {
  APPLY_CHANNELS,
  CV_VARIANTS,
  JOB_STATUSES,
  inferDefaultChannel,
  type ApplyChannel,
  type CvVariant,
  type JobRecord,
  type JobStatus,
  type StatusEventRecord,
} from "@/lib/constants";
import {
  cvBadgeClass,
  formatDateTime,
  formatShortDate,
  statusBadgeClass,
  tierBadgeClass,
} from "./ui-badges";

interface Props {
  job: JobRecord;
  onClose: () => void;
  onUpdated: (job: JobRecord) => void;
  onDeleted: (id: number) => void;
}

function isHttpUrl(url: string): boolean {
  return url.startsWith("http://") || url.startsWith("https://");
}

export function JobDetailDrawer({ job, onClose, onUpdated, onDeleted }: Props) {
  const [status, setStatus] = useState<JobStatus>(job.status);
  const [applyChannel, setApplyChannel] = useState<ApplyChannel | "">(
    job.apply_channel ?? inferDefaultChannel(job.source_portal),
  );
  const [appliedCv, setAppliedCv] = useState<CvVariant | "">(
    job.applied_cv ?? job.recommended_cv ?? "",
  );
  const [appliedSalary, setAppliedSalary] = useState(
    job.applied_salary ?? job.target_salary ?? "",
  );
  const [nextAction, setNextAction] = useState(job.next_action ?? "");
  const [nextActionDate, setNextActionDate] = useState(job.next_action_date ?? "");
  const [notes, setNotes] = useState(job.notes ?? "");
  const [eventNote, setEventNote] = useState("");

  const [events, setEvents] = useState<StatusEventRecord[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/jobs/${job.id}`)
      .then((res) =>
        res.ok ? res.json() : Promise.reject(new Error("Gagal memuat riwayat")),
      )
      .then((data) => {
        if (!cancelled) {
          setEvents(data.events ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) setEvents([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingEvents(false);
      });

    return () => {
      cancelled = true;
    };
  }, [job.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!job) return;
    setSaving(true);
    setError(null);

    try {
      const res = await fetch(`/api/jobs/${job.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          apply_channel: applyChannel || null,
          applied_cv: appliedCv || null,
          applied_salary: appliedSalary || null,
          next_action: nextAction || null,
          next_action_date: nextActionDate || null,
          notes: notes || null,
          event_note: eventNote || null,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error || "Gagal menyimpan perubahan");
      }
      onUpdated(payload.job);
      if (payload.event) {
        setEvents((prev) => [payload.event, ...prev]);
      }
      setEventNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!job) return;
    const ok = window.confirm(
      `Hapus "${job.title} - ${job.company}" dari tracker secara permanen?`,
    );
    if (!ok) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/jobs/${job.id}`, { method: "DELETE" });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        throw new Error(payload.error || "Gagal menghapus");
      }
      onDeleted(job.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus");
      setDeleting(false);
    }
  }

  const breakdown = job.score_breakdown;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end bg-black/70 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Detail ${job.title}`}
    >
      <div className="w-full md:w-[500px] max-h-[92dvh] md:max-h-none bg-slate-900 border-t md:border-t-0 md:border-l border-slate-800 rounded-t-2xl md:rounded-none flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-slate-800 bg-slate-900/95">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              {job.score !== null && (
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${tierBadgeClass(job.tier)}`}
                >
                  {job.score} · {job.tier}
                </span>
              )}
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${statusBadgeClass(job.status)}`}
              >
                {job.status}
              </span>
              {job.recommended_cv && (
                <span
                  className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-mono ${cvBadgeClass(job.recommended_cv)}`}
                >
                  CV {job.recommended_cv}
                </span>
              )}
            </div>
            <h2 className="text-base font-semibold text-white leading-snug break-words">
              {job.title}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {job.company} · {job.source_portal} · Scan {formatShortDate(job.scanned_date)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail"
            className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
          {/* Quick Meta & External Link */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-300">
              {job.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-slate-500" />
                  {job.location}
                </span>
              )}
              {job.work_mode !== "Unknown" && (
                <span className="text-slate-400">{job.work_mode}</span>
              )}
              {job.employment_type !== "Unknown" && (
                <span className="text-slate-400">{job.employment_type}</span>
              )}
            </div>

            {(job.listed_salary || job.target_salary) && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-300">
                {job.listed_salary && (
                  <span>
                    Gaji JD: <strong className="text-white">{job.listed_salary}</strong>
                  </span>
                )}
                {job.target_salary && (
                  <span>
                    Target: <strong className="text-emerald-300">{job.target_salary}</strong>
                  </span>
                )}
              </div>
            )}

            {job.labels.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {job.labels.map((lbl) => (
                  <span
                    key={lbl}
                    className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300"
                  >
                    {lbl}
                  </span>
                ))}
              </div>
            )}

            {breakdown && (
              <div className="grid grid-cols-5 gap-1.5 pt-1 text-center font-mono text-[11px]">
                {[
                  ["W", breakdown.w, 40],
                  ["T", breakdown.t, 25],
                  ["L", breakdown.l, 15],
                  ["N", breakdown.n, 10],
                  ["D", breakdown.d, 10],
                ].map(([label, val, max]) => (
                  <div
                    key={String(label)}
                    className="rounded-lg bg-slate-900 border border-slate-800 py-1"
                  >
                    <div className="text-slate-500">{label}</div>
                    <div className="text-slate-200 font-semibold">
                      {val ?? "-"}/{max}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {job.summary_reason && (
              <p className="text-slate-300 leading-relaxed pt-1 border-t border-slate-800/80">
                {job.summary_reason}
              </p>
            )}

            {job.recommended_projects.length > 0 && (
              <div className="pt-1 border-t border-slate-800/80">
                <div className="text-slate-500 mb-1">Proyek direkomendasikan:</div>
                <ul className="list-disc list-inside space-y-0.5 text-slate-300">
                  {job.recommended_projects.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            )}

            {isHttpUrl(job.url) && (
              <a
                href={job.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 font-medium pt-1"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka Halaman Lowongan
              </a>
            )}
          </div>

          {/* Form Update Progress */}
          <form onSubmit={handleSave} className="space-y-3.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Update Progress & Lamaran
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Stage / Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as JobStatus)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                >
                  {JOB_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Channel Apply</label>
                <select
                  value={applyChannel}
                  onChange={(e) => setApplyChannel(e.target.value as ApplyChannel | "")}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                >
                  <option value="">- Belum dipilih -</option>
                  {APPLY_CHANNELS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">CV Dipakai</label>
                <select
                  value={appliedCv}
                  onChange={(e) => setAppliedCv(e.target.value as CvVariant | "")}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                >
                  <option value="">- Pilih CV -</option>
                  {CV_VARIANTS.map((cv) => (
                    <option key={cv} value={cv}>
                      {cv}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Gaji Dipasang</label>
                <input
                  type="text"
                  value={appliedSalary}
                  onChange={(e) => setAppliedSalary(e.target.value)}
                  placeholder="mis. Rp 7 jt"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Next Action</label>
                <input
                  type="text"
                  value={nextAction}
                  onChange={(e) => setNextAction(e.target.value)}
                  placeholder="mis. Interview HR / Follow up"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Tanggal Next Action</label>
                <div className="relative">
                  <input
                    type="date"
                    value={nextActionDate}
                    onChange={(e) => setNextActionDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Log Update Baru (masuk ke Timeline)
              </label>
              <input
                type="text"
                value={eventNote}
                onChange={(e) => setEventNote(e.target.value)}
                placeholder="mis. HR WA jadwal interview Jumat 10:00"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Catatan Umum</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Catatan gaji, kontak rekruter, syarat khusus..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting || saving}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 px-3 py-2.5 text-xs font-medium text-rose-300 hover:bg-rose-500/10 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                Hapus
              </button>

              <button
                type="submit"
                disabled={saving}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Simpan Perubahan
              </button>
            </div>
          </form>

          {/* Activity Timeline */}
          <div className="pt-2 border-t border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Riwayat Progress (Timeline)
              </h3>
              {job.applied_at && (
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <Calendar className="h-3 w-3" />
                  Apply {formatShortDate(job.applied_at)}
                </span>
              )}
            </div>

            {loadingEvents ? (
              <div className="flex items-center gap-2 text-xs text-slate-400 py-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Memuat riwayat...
              </div>
            ) : events.length === 0 ? (
              <p className="text-xs text-slate-500">Belum ada riwayat perubahan status.</p>
            ) : (
              <ol className="space-y-2.5 border-l border-slate-800 pl-3.5 ml-1">
                {events.map((ev) => (
                  <li key={ev.id} className="relative text-xs">
                    <span className="absolute -left-[19px] top-1.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-4 ring-slate-900" />
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-slate-200">
                        {ev.from_status ? `${ev.from_status} -> ${ev.to_status}` : ev.to_status}
                      </span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-400">
                        {ev.actor}
                      </span>
                    </div>
                    {ev.note && (
                      <p className="text-slate-300 mt-0.5 leading-snug">{ev.note}</p>
                    )}
                    <div className="inline-flex items-center gap-1 text-[11px] text-slate-500 mt-0.5">
                      <Clock className="h-3 w-3" />
                      {formatDateTime(ev.occurred_at)}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
