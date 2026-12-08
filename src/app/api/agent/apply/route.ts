import { NextResponse } from "next/server";
import { verifyAgentApiKey } from "@/lib/auth";
import { normalizeTitle, normalizeUrl, todayJakartaIso } from "@/lib/constants";
import { createAdminSupabase } from "@/lib/supabase/server";
import { agentApplySchema } from "@/lib/validation";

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

  const parsed = agentApplySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Payload apply tidak valid", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const supabase = createAdminSupabase();
  const data = parsed.data;
  const cleanUrl = data.url ? normalizeUrl(data.url) : null;
  const cleanTitle = data.title ? normalizeTitle(data.title) : null;

  let existing = null;
  if (data.id) {
    const res = await supabase.from("jobs").select("*").eq("id", data.id).maybeSingle();
    if (res.error) return NextResponse.json({ error: res.error.message }, { status: 500 });
    existing = res.data;
  } else if (cleanUrl) {
    let query = supabase.from("jobs").select("*").eq("url", cleanUrl);
    if (cleanTitle) {
      query = query.eq("title", cleanTitle);
    }
    const res = await query;
    if (res.error) return NextResponse.json({ error: res.error.message }, { status: 500 });
    if ((res.data?.length ?? 0) > 1) {
      return NextResponse.json(
        {
          error:
            "URL cocok dengan lebih dari 1 posisi (mis. LinkedIn Post multi-posisi). Sertakan --title atau --id.",
          matches: res.data?.map((r) => ({ id: r.id, title: r.title, company: r.company })),
        },
        { status: 409 },
      );
    }
    existing = res.data?.[0] ?? null;
  }

  const nowIso = new Date().toISOString();

  if (!existing) {
    if (!cleanUrl || !cleanTitle || !data.company) {
      return NextResponse.json(
        {
          error:
            "Lowongan belum ada di database. Sertakan url, title, dan company untuk membuat entri baru.",
        },
        { status: 404 },
      );
    }

    const { data: created, error: createErr } = await supabase
      .from("jobs")
      .insert({
        scanned_date: todayJakartaIso(),
        source_portal: data.source_portal ?? "Manual",
        url: cleanUrl,
        title: cleanTitle,
        company: data.company.trim(),
        tier: "Manual",
        recommended_cv: data.applied_cv ?? null,
        status: data.status,
        apply_channel: data.apply_channel,
        applied_cv: data.applied_cv ?? null,
        applied_salary: data.applied_salary,
        applied_at: data.status === "Applied" ? data.applied_at ?? nowIso : null,
        notes: data.notes,
      })
      .select("*")
      .single();

    if (createErr) {
      return NextResponse.json({ error: createErr.message }, { status: 500 });
    }

    await supabase.from("status_events").insert({
      job_id: created.id,
      from_status: null,
      to_status: created.status,
      actor: "job-apply",
      note: data.event_note ?? data.notes ?? `Dilamar via ${data.apply_channel}`,
    });

    return NextResponse.json({ job: created, created: true }, { status: 201 });
  }

  const mergedNotes = data.notes
    ? existing.notes && !existing.notes.includes(data.notes)
      ? `${existing.notes} | ${data.notes}`
      : data.notes
    : existing.notes;

  const { data: updated, error: updateErr } = await supabase
    .from("jobs")
    .update({
      status: data.status,
      apply_channel: data.apply_channel,
      applied_cv: data.applied_cv ?? existing.applied_cv ?? existing.recommended_cv,
      applied_salary: data.applied_salary ?? existing.applied_salary,
      applied_at:
        data.status === "Applied"
          ? data.applied_at ?? existing.applied_at ?? nowIso
          : existing.applied_at,
      notes: mergedNotes,
    })
    .eq("id", existing.id)
    .select("*")
    .single();

  if (updateErr) {
    return NextResponse.json({ error: updateErr.message }, { status: 500 });
  }

  await supabase.from("status_events").insert({
    job_id: existing.id,
    from_status: existing.status,
    to_status: data.status,
    actor: "job-apply",
    note:
      data.event_note ??
      `Update via job-apply (${data.apply_channel}${data.applied_cv ? `, CV ${data.applied_cv}` : ""})`,
  });

  return NextResponse.json({ job: updated, created: false });
}
