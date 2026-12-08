import {
  POST_APPLY_STATUSES,
  inferDefaultChannel,
  normalizeTitle,
  normalizeUrl,
  todayJakartaIso,
  type ApplyChannel,
  type CvVariant,
  type JobRecord,
  type JobStatus,
  type ScanRunRecord,
  type SourcePortal,
  type StatusEventRecord,
} from "./constants";
import { getSupabase } from "./supabase";

export async function fetchDashboardData(): Promise<{
  jobs: JobRecord[];
  scanRuns: ScanRunRecord[];
}> {
  const supabase = getSupabase();
  const [jobsRes, runsRes] = await Promise.all([
    supabase
      .from("jobs")
      .select("*")
      .order("scanned_date", { ascending: false })
      .order("score", { ascending: false, nullsFirst: false })
      .order("id", { ascending: false })
      .limit(1000),
    supabase
      .from("scan_runs")
      .select("*")
      .order("run_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  if (jobsRes.error) throw new Error(jobsRes.error.message);
  if (runsRes.error) throw new Error(runsRes.error.message);

  return {
    jobs: (jobsRes.data ?? []) as JobRecord[],
    scanRuns: (runsRes.data ?? []) as ScanRunRecord[],
  };
}

export async function fetchJobEvents(jobId: number): Promise<StatusEventRecord[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("status_events")
    .select("*")
    .eq("job_id", jobId)
    .order("occurred_at", { ascending: false })
    .order("id", { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []) as StatusEventRecord[];
}

export interface CreateManualJobInput {
  title: string;
  company: string;
  url: string;
  source_portal: SourcePortal;
  apply_channel: ApplyChannel;
  applied_cv: CvVariant;
  status: JobStatus;
  location: string | null;
  applied_salary: string | null;
  notes: string | null;
}

export async function createManualJob(
  input: CreateManualJobInput,
): Promise<JobRecord> {
  const supabase = getSupabase();
  const title = normalizeTitle(input.title);
  const company = input.company.trim();
  if (!title || !company) {
    throw new Error("Posisi dan perusahaan wajib diisi.");
  }

  const rawUrl =
    input.url.trim() ||
    `manual://${encodeURIComponent(company.toLowerCase())}/${Date.now()}`;
  const isApplied = POST_APPLY_STATUSES.has(input.status);

  const { data: created, error } = await supabase
    .from("jobs")
    .insert({
      scanned_date: todayJakartaIso(),
      source_portal: input.source_portal,
      url: normalizeUrl(rawUrl),
      title,
      company,
      location: input.location || null,
      tier: "Manual",
      recommended_cv: input.applied_cv,
      status: input.status,
      apply_channel: input.apply_channel,
      applied_cv: isApplied ? input.applied_cv : null,
      applied_salary: input.applied_salary || null,
      applied_at: isApplied ? new Date().toISOString() : null,
      notes: input.notes || null,
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("Lowongan dengan link dan judul yang sama sudah tercatat.");
    }
    throw new Error(error.message);
  }

  await supabase.from("status_events").insert({
    job_id: created.id,
    from_status: null,
    to_status: created.status,
    actor: "user",
    note: input.notes || "Ditambahkan manual lewat dashboard",
  });

  return created as JobRecord;
}

export interface UpdateJobInput {
  status?: JobStatus;
  apply_channel?: ApplyChannel | null;
  applied_cv?: CvVariant | null;
  applied_salary?: string | null;
  next_action?: string | null;
  next_action_date?: string | null;
  notes?: string | null;
  event_note?: string | null;
}

export async function updateJob(
  existing: JobRecord,
  patch: UpdateJobInput,
): Promise<{ job: JobRecord; event: StatusEventRecord | null }> {
  const supabase = getSupabase();
  const nextStatus = patch.status ?? existing.status;
  const statusChanged = nextStatus !== existing.status;

  const updatePayload: Record<string, unknown> = {};
  if (patch.status !== undefined) updatePayload.status = patch.status;
  if (patch.apply_channel !== undefined)
    updatePayload.apply_channel = patch.apply_channel;
  if (patch.applied_cv !== undefined) updatePayload.applied_cv = patch.applied_cv;
  if (patch.applied_salary !== undefined)
    updatePayload.applied_salary = patch.applied_salary;
  if (patch.next_action !== undefined) updatePayload.next_action = patch.next_action;
  if (patch.next_action_date !== undefined)
    updatePayload.next_action_date = patch.next_action_date;
  if (patch.notes !== undefined) updatePayload.notes = patch.notes;

  if (POST_APPLY_STATUSES.has(nextStatus)) {
    if (!existing.applied_at) {
      updatePayload.applied_at = new Date().toISOString();
    }
    if (!existing.apply_channel && !patch.apply_channel) {
      updatePayload.apply_channel = inferDefaultChannel(existing.source_portal);
    }
    if (!existing.applied_cv && !patch.applied_cv && existing.recommended_cv) {
      updatePayload.applied_cv = existing.recommended_cv;
    }
  }

  let updatedJob = existing;
  if (Object.keys(updatePayload).length > 0) {
    const { data, error } = await supabase
      .from("jobs")
      .update(updatePayload)
      .eq("id", existing.id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    updatedJob = data as JobRecord;
  }

  let createdEvent: StatusEventRecord | null = null;
  if (statusChanged || patch.event_note) {
    const { data: ev } = await supabase
      .from("status_events")
      .insert({
        job_id: existing.id,
        from_status: existing.status,
        to_status: nextStatus,
        actor: "user",
        note: patch.event_note || null,
      })
      .select("*")
      .single();
    createdEvent = (ev as StatusEventRecord) ?? null;
  }

  return { job: updatedJob, event: createdEvent };
}

export async function deleteJob(jobId: number): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.from("jobs").delete().eq("id", jobId);
  if (error) throw new Error(error.message);
}
