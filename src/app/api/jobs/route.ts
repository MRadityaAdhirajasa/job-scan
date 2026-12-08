import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/auth";
import {
  normalizeTitle,
  normalizeUrl,
  todayJakartaIso,
  type JobStatus,
} from "@/lib/constants";
import { createJobSchema } from "@/lib/validation";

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

export async function GET() {
  const auth = await requireAuthenticatedUser();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [jobsRes, runsRes] = await Promise.all([
    auth.supabase
      .from("jobs")
      .select("*")
      .order("scanned_date", { ascending: false })
      .order("score", { ascending: false, nullsFirst: false })
      .order("id", { ascending: false })
      .limit(1000),
    auth.supabase
      .from("scan_runs")
      .select("*")
      .order("run_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  if (jobsRes.error) {
    return NextResponse.json({ error: jobsRes.error.message }, { status: 500 });
  }
  if (runsRes.error) {
    return NextResponse.json({ error: runsRes.error.message }, { status: 500 });
  }

  return NextResponse.json({
    jobs: jobsRes.data ?? [],
    scanRuns: runsRes.data ?? [],
  });
}

export async function POST(request: Request) {
  const auth = await requireAuthenticatedUser();
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body JSON tidak valid" }, { status: 400 });
  }

  const parsed = createJobSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Input tidak valid", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const nowIso = new Date().toISOString();
  const isApplied = POST_APPLY_STATUSES.has(data.status);

  const insertPayload = {
    scanned_date: data.scanned_date ?? todayJakartaIso(),
    source_portal: data.source_portal,
    url: normalizeUrl(data.url),
    title: normalizeTitle(data.title),
    company: data.company.trim(),
    location: data.location,
    work_mode: data.work_mode,
    employment_type: data.employment_type,
    score: data.score ?? null,
    score_breakdown: data.score_breakdown ?? null,
    tier: data.tier,
    labels: data.labels,
    recommended_cv: data.recommended_cv ?? data.applied_cv ?? null,
    recommended_projects: data.recommended_projects,
    listed_salary: data.listed_salary,
    target_salary: data.target_salary,
    summary_reason: data.summary_reason,
    status: data.status,
    apply_channel: data.apply_channel ?? null,
    applied_cv: data.applied_cv ?? (isApplied ? data.recommended_cv ?? null : null),
    applied_salary: data.applied_salary,
    applied_at: data.applied_at ?? (isApplied ? nowIso : null),
    next_action: data.next_action,
    next_action_date: data.next_action_date ?? null,
    notes: data.notes,
  };

  const { data: created, error } = await auth.supabase
    .from("jobs")
    .insert(insertPayload)
    .select("*")
    .single();

  if (error) {
    const status = error.code === "23505" ? 409 : 500;
    return NextResponse.json(
      {
        error:
          status === 409
            ? "Lowongan dengan link dan judul yang sama sudah tercatat."
            : error.message,
      },
      { status },
    );
  }

  await auth.supabase.from("status_events").insert({
    job_id: created.id,
    from_status: null,
    to_status: created.status,
    actor: "user",
    note: data.notes ?? "Ditambahkan manual lewat dashboard",
  });

  return NextResponse.json({ job: created }, { status: 201 });
}
