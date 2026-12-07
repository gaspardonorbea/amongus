// Staff (admin/host) authentication for Edge Functions. The browser sends the
// staff member's Supabase Auth JWT; the role always comes from admin_users.
import { adminClient } from "./http.ts";

export type StaffRole = "admin" | "host";
export interface Staff { userId: string; role: StaffRole }

export async function staffFromRequest(req: Request): Promise<Staff | null> {
  const auth = req.headers.get("authorization") ?? "";
  const jwt = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (!jwt) return null;
  const sb = adminClient();
  const { data, error } = await sb.auth.getUser(jwt);
  if (error || !data.user) return null;
  const { data: row } = await sb.from("admin_users").select("role").eq("user_id", data.user.id).maybeSingle();
  if (!row) return null;
  return { userId: data.user.id, role: row.role as StaffRole };
}
