import { createAdminSupabase, jsonResponse, verifyAgentApiKey } from "../_lib/agent.js";
import {
  agentApplySchema,
  normalizeTitle,
  normalizeUrl,
  todayJakartaIso,
} from "../_lib/schemas.js";

export async function POST(request: Request) {
  if (!verifyAgentApiKey(request)) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Body JSON tidak valid" }, 400);
  }

  const parsed = agentApplySchema.safeParse(body);
  if (!parsed.success) {
    return jsonResponse(
      { error: "Payload apply tidak valid", details: parsed.error.flatten() },
      400,
    );
  }

  const supabase = createAdminSupabase();
  const data = parsed.data;
  const cleanUrl = data.url ? normalizeUrl(data.url) : null;
  const cleanTitle = data.title ? normalizeTitle(data.title) : null;

  let existing = null;
  if (data.id) {
    const res = await supabase.from("jobs").select("*").eq("id", data.id).maybeSingle();
    if (res.error) return jsonResponse({ error: res.error.message }, 500);
    existing = res.data;
  } else if (cleanUrl) {
    let query = supabase.from("jobs").select("*").eq("url", cleanUrl);
    if (cleanTitle) {
      query = query.eq("title", cleanTitle);
    }
    const res = await query;
    if (res.error) return jsonResponse({ error: res.error.message }, 500);
    if ((res.data?.length ?? 0) > 1) {
      return jsonResponse(
        {
          error:
            "URL cocok dengan lebih dari 1 posisi (mis. LinkedIn Post multi-posisi). Sertakan --title atau --id.",
          matches: res.data?.map((r) => ({ id: r.id, title: r.title, company: r.company })),
        },
        409,
      );
    }
    existing = res.data?.[0] ?? null;
  }

  const nowIso = new Date().toISOString();

  if (!existing) {
    if (!cleanUrl || !cleanTitle || !data.company) {
      return jsonResponse(
        {
          error:
            "Lowongan belum ada di database. Sertakan url, title, dan company untuk membuat entri baru.",
        },
        404,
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
      return jsonResponse({ error: createErr.message }, 500);
    }

    await supabase.from("status_events").insert({
      job_id: created.id,
      from_status: null,
      to_status: created.status,
      actor: "job-apply",
      note: data.event_note ?? data.notes ?? `Dilamar via ${data.apply_channel}`,
    });

    return jsonResponse({ job: created, created: true }, 201);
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
    return jsonResponse({ error: updateErr.message }, 500);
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

  return jsonResponse({ job: updated, created: false });
}
