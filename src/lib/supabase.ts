import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && anonKey);

// The anon (publishable) key is public by design: RLS decides what it can do.
// The public client never signs in, so public pages always see what a visitor sees.
export const supabase = createClient(url ?? "http://localhost:54321", anonKey ?? "missing-anon-key", {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "auhub.public" },
  realtime: { params: { eventsPerSecond: 10 } },
});

// Staff (admins and hosts) sign in on this separate client.
export const staffSupabase = createClient(url ?? "http://localhost:54321", anonKey ?? "missing-anon-key", {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: "auhub.staff" },
  realtime: { params: { eventsPerSecond: 10 } },
});

export const SUPABASE_URL = url ?? "";
export const FUNCTIONS_URL = `${SUPABASE_URL}/functions/v1`;

export function avatarUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return `${SUPABASE_URL}/storage/v1/object/public/avatars/${encodeURIComponent(path)}`;
}
