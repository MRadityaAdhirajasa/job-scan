import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/auth";
import { inferDefaultChannel, type JobStatus, type SourcePortal } from "@/lib/constants";
import { updateJobSchema } from "@/lib/validation";

const POST_APPLY_STATUSES = new Set<JobStatus>([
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

function parseJobId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuthenticatedUser();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: rawId } = await context.params;
  const jobId = parseJobId(rawId);
  if (!jobId) {
    return NextResponse.json({ error: "ID lowongan tidak valid" }, { status: 400 });
  }

  const [jobRes, eventsRes] = await Promise.all([
    auth.supabase.from("jobs").select("*").eq("id", jobId).maybeSingle(),
    auth.supabase
      .from("status_events")
      .select("*")
      .eq("job_id", jobId)
      .order("occurred_at", { ascending: false })
      .order("id", { ascending: false }),
  ]);

  if (jobRes.error) {
    return NextResponse.json({ error: jobRes.error.message }, { status: 500 });
  }
  if (!jobRes.data) {
    return NextResponse.json({ error: "Lowongan tidak ditemukan" }, { status: 404 });
  }

  return NextResponse.json({
    job: jobRes.data,
    events: eventsRes.data ?? [],
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuthenticatedUser();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: rawId } = await context.params;
  const jobId = parseJobId(rawId);
  if (!jobId) {
    return NextResponse.json({ error: "ID lowongan tidak valid" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body JSON tidak valid" }, { status: 400 });
  }

  const parsed = updateJobSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Input tidak valid", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { data: existing, error: fetchErr } = await auth.supabase
    .from("jobs")
    .select("*")
    .eq("id", jobId)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }
  if (!existing) {
    return NextResponse.json({ error: "Lowongan tidak ditemukan" }, { status: 404 });
  }

  const { event_note, ...fields } = parsed.data;
  const nextStatus = fields.status ?? (existing.status as JobStatus);
  const statusChanged = nextStatus !== existing.status;

  const updatePayload: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) {
      updatePayload[k] = v;
    }
  }

  // Isi otomatis applied_at, apply_channel, dan applied_cv saat pertama kali masuk tahap Applied+
  if (POST_APPLY_STATUSES.has(nextStatus)) {
    if (!existing.applied_at && !fields.applied_at) {
      updatePayload.applied_at = new Date().toISOString();
    }
    if (!existing.apply_channel && !fields.apply_channel) {
      updatePayload.apply_channel = inferDefaultChannel(
        existing.source_portal as SourcePortal,
      );
    }
    if (!existing.applied_cv && !fields.applied_cv && existing.recommended_cv) {
      updatePayload.applied_cv = existing.recommended_cv;
    }
  }

  let updatedJob = existing;
  if (Object.keys(updatePayload).length > 0) {
    const { data, error } = await auth.supabase
      .from("jobs")
      .update(updatePayload)
      .eq("id", jobId)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    updatedJob = data;
  }

  let createdEvent = null;
  if (statusChanged || event_note) {
    const { data: ev } = await auth.supabase
      .from("status_events")
      .insert({
        job_id: jobId,
        from_status: existing.status,
        to_status: nextStatus,
        actor: "user",
        note: event_note ?? null,
      })
      .select("*")
      .single();
    createdEvent = ev ?? null;
  }

  return NextResponse.json({ job: updatedJob, event: createdEvent });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuthenticatedUser();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: rawId } = await context.params;
  const jobId = parseJobId(rawId);
  if (!jobId) {
    return NextResponse.json({ error: "ID lowongan tidak valid" }, { status: 400 });
  }

  const { error } = await auth.supabase.from("jobs").delete().eq("id", jobId);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
