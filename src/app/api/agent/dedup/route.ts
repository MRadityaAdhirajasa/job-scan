import { NextResponse } from "next/server";
import { verifyAgentApiKey } from "@/lib/auth";
import { createAdminSupabase } from "@/lib/supabase/server";

export async function GET(request: Request) {
  if (!verifyAgentApiKey(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createAdminSupabase();
  const { data, error } = await supabase
    .from("jobs")
    .select("id, url, title, company, source_portal, status, scanned_date")
    .order("scanned_date", { ascending: false })
    .limit(5000);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    count: data?.length ?? 0,
    items: data ?? [],
  });
}
