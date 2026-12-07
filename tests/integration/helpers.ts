// Integration test helpers: talk to a running local Supabase stack
// (`supabase start` + `supabase functions serve`).
import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

interface Status { API_URL: string; ANON_KEY: string; SERVICE_ROLE_KEY: string }

let status: Status | null = null;
export function local(): Status {
  if (status) return status;
  if (process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    status = {
      API_URL: process.env.SUPABASE_URL,
      ANON_KEY: process.env.SUPABASE_ANON_KEY,
      SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    };
  } else {
    status = JSON.parse(execSync("supabase status -o json", { stdio: ["ignore", "pipe", "ignore"] }).toString());
  }
  return status!;
}

export const fnUrl = (name: string) => `${local().API_URL}/functions/v1/${name}`;

export function anon(): SupabaseClient {
  return createClient(local().API_URL, local().ANON_KEY, { auth: { persistSession: false } });
}
export function service(): SupabaseClient {
  return createClient(local().API_URL, local().SERVICE_ROLE_KEY, { auth: { persistSession: false } });
}

export const uniq = (p = "T") => `${p}${Math.random().toString(36).slice(2, 9)}`;

export async function createEvent(over: Record<string, unknown> = {}): Promise<string> {
  const { data, error } = await service().from("events").insert({
    title: `Test ${uniq()}`,
    starts_at: new Date(Date.now() + 86_400_000).toISOString(),
    ends_at: new Date(Date.now() + 86_400_000 + 3 * 3_600_000).toISOString(),
    status: "open",
    registration_open: true,
    ...over,
  }).select("id").single();
  if (error) throw error;
  return data.id;
}

export async function deleteEvents(ids: string[]) {
  if (ids.length) await service().from("events").delete().in("id", ids);
}

/** Form fields; pass an array for event_id to sign up for several slots. */
export async function registerHttp(fields: Record<string, string | string[]>, avatar?: { bytes: Uint8Array; type: string }) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const x of [v].flat()) form.append(k, x);
  if (avatar) form.set("avatar", new Blob([avatar.bytes], { type: avatar.type }), "avatar.bin");
  const res = await fetch(fnUrl("register"), { method: "POST", body: form, headers: { apikey: local().ANON_KEY } });
  return { status: res.status, body: await res.json() };
}

export async function postJson(name: string, body: unknown) {
  const res = await fetch(fnUrl(name), {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: local().ANON_KEY },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

/** Creates a staff login (admin or host). Sign-ups are disabled, so the service role does it. */
export async function createStaff(role: "admin" | "host") {
  const email = `${uniq(role)}@test.local`.toLowerCase();
  const password = `pw-${uniq()}-${uniq()}`;
  const svc = service();
  const { data, error } = await svc.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const { error: e2 } = await svc.from("admin_users").insert({ user_id: data.user.id, role, display_name: role === "admin" ? "Test admin" : "Test host" });
  if (e2) throw e2;
  const client = createClient(local().API_URL, local().ANON_KEY, { auth: { persistSession: false } });
  const { data: s, error: e3 } = await client.auth.signInWithPassword({ email, password });
  if (e3) throw e3;
  return { email, password, userId: data.user.id, client, jwt: s.session!.access_token };
}

export async function deleteStaff(userIds: string[]) {
  for (const id of userIds) await service().auth.admin.deleteUser(id);
}

export async function adminFn(jwt: string | null, body: unknown) {
  const res = await fetch(fnUrl("admin"), {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: local().ANON_KEY, ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
