import { NextResponse } from "next/server";
import { verifyAgentApiKey } from "@/lib/auth";
import { normalizeTitle, normalizeUrl, todayJakartaIso } from "@/lib/constants";
import { createAdminSupabase } from "@/lib/supabase/server";
import { agentScanBatchSchema } from "@/lib/validation";

export async function POST(request: Request) {
  if (!verifyAgentApiKey(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body JSON tidak valid" }, { status: 400 });
  }

  const parsed = agentScanBatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Payload scan tidak valid", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const supabase = createAdminSupabase();
  const payload = parsed.data;
  const runDate = payload.run_date ?? todayJakartaIso();

  let scanRunId: number | null = null;
  if (payload.create_run) {
    const portals =
      payload.portals_scanned.length > 0
        ? payload.portals_scanned
        : Array.from(new Set(payload.jobs.map((j) => j.source_portal)));

    const { data: run, error: runErr } = await supabase
      .from("scan_runs")
      .insert({
        run_date: runDate,
        scan_window: payload.scan_window,
        portals_scanned: portals,
        total_found: payload.jobs.length,
        gate_rejected_summary: payload.gate_rejected_summary,
        notes: payload.notes,
      })
      .select("id")
      .single();

    if (runErr) {
      return NextResponse.json({ error: runErr.message }, { status: 500 });
    }
    scanRunId = run.id;
  }

  // Deduplikasi internal dalam batch yang sama berdasarkan (normalizedUrl, normalizedTitle)
  const seen = new Set<string>();
  const rows = [];
  for (const j of payload.jobs) {
    const url = normalizeUrl(j.url);
    const title = normalizeTitle(j.title);
    const key = `${url.toLowerCase()}::${title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const isApplied = j.status !== "Scanned" && j.status !== "Shortlisted" && j.status !== "Skipped" && j.status !== "Drafted-GForm";
    rows.push({
      scan_run_id: scanRunId,
      scanned_date: j.scanned_date ?? runDate,
      source_portal: j.source_portal,
      url,
      title,
      company: j.company.trim(),
      location: j.location,
      work_mode: j.work_mode,
      employment_type: j.employment_type,
      score: j.score ?? null,
      score_breakdown: j.score_breakdown ?? null,
      tier: j.tier,
      labels: j.labels,
      recommended_cv: j.recommended_cv ?? null,
      recommended_projects: j.recommended_projects,
      listed_salary: j.listed_salary,
      target_salary: j.target_salary,
      summary_reason: j.summary_reason,
      status: j.status,
      apply_channel: j.apply_channel ?? null,
      applied_cv: j.applied_cv ?? null,
      applied_salary: j.applied_salary,
      applied_at: j.applied_at ?? (isApplied ? new Date().toISOString() : null),
      next_action: j.next_action,
      next_action_date: j.next_action_date ?? null,
      notes: j.notes,
    });
  }

  const { data: insertedRows, error: upsertErr } = await supabase
    .from("jobs")
    .upsert(rows, { onConflict: "url,title", ignoreDuplicates: true })
    .select("id, url, title, company, status");

  if (upsertErr) {
    return NextResponse.json({ error: upsertErr.message }, { status: 500 });
  }

  const created = insertedRows ?? [];
  if (created.length > 0) {
    await supabase.from("status_events").insert(
      created.map((row) => ({
        job_id: row.id,
        from_status: null,
        to_status: row.status,
        actor: row.status === "Scanned" ? "job-scan" : "job-apply",
        note: `Masuk dari sync batch (${payload.scan_window})`,
      })),
    );
  }

  return NextResponse.json({
    scan_run_id: scanRunId,
    received: payload.jobs.length,
    inserted: created.length,
    skipped_duplicates: rows.length - created.length,
    jobs: created,
  });
}
