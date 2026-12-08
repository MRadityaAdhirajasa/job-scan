import { timingSafeEqual } from "node:crypto";
import { createServerSupabase } from "./supabase/server";

export function verifyAgentApiKey(request: Request): boolean {
  const expected = process.env.AGENT_API_KEY;
  if (!expected || expected.length < 16) return false;

  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;
  const provided = header.slice("Bearer ".length).trim();

  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function requireAuthenticatedUser() {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }
  return { supabase, user };
}
