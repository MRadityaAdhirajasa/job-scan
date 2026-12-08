import { createAdminSupabase, jsonResponse, verifyAgentApiKey } from "../_lib/agent.js";

export async function GET(request: Request) {
  if (!verifyAgentApiKey(request)) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const supabase = createAdminSupabase();
  const { data, error } = await supabase
    .from("jobs")
    .select("id, url, title, company, source_portal, status, scanned_date")
    .order("scanned_date", { ascending: false })
    .limit(5000);

  if (error) {
    return jsonResponse({ error: error.message }, 500);
  }

  return jsonResponse({
    count: data?.length ?? 0,
    items: data ?? [],
  });
}
