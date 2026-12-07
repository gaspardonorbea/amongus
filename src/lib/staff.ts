// Staff sign-in (Supabase Auth). The role shown in the UI comes from
// admin_users; every write is checked again by RLS or the server.
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { FUNCTIONS_URL, staffSupabase } from "./supabase";
import { ApiError } from "./api";

export type StaffRole = "admin" | "host";

export interface StaffState {
  loading: boolean;
  session: Session | null;
  role: StaffRole | null;
  displayName: string | null;
}

export function useStaff(): StaffState {
  const [state, setState] = useState<StaffState>({ loading: true, session: null, role: null, displayName: null });

  useEffect(() => {
    let alive = true;
    async function apply(session: Session | null) {
      if (!session) {
        if (alive) setState({ loading: false, session: null, role: null, displayName: null });
        return;
      }
      const { data } = await staffSupabase.from("admin_users").select("role,display_name").eq("user_id", session.user.id).maybeSingle();
      if (alive) setState({ loading: false, session, role: (data?.role as StaffRole) ?? null, displayName: data?.display_name ?? null });
    }
    staffSupabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = staffSupabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") void apply(session);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return state;
}

export async function signIn(email: string, password: string): Promise<string | null> {
  const { error } = await staffSupabase.auth.signInWithPassword({ email: email.trim(), password });
  if (!error) return null;
  if (error.status === 400 || /invalid/i.test(error.message)) return "E-mailadres of wachtwoord klopt niet.";
  if (error.status === 429) return "Te veel pogingen. Wacht even en probeer opnieuw.";
  return "Inloggen lukte niet. Probeer opnieuw.";
}

export const signOut = () => staffSupabase.auth.signOut();

/** Calls the admin Edge Function with the staff member's JWT. */
export function adminCall<T>(body: Record<string, unknown>): Promise<T> {
  return staffCall<T>("admin", body);
}

/** Calls a staff-only Edge Function with the staff member's JWT. */
export async function staffCall<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const { data } = await staffSupabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError(401, "not_staff", "Je bent niet meer ingelogd.");
  let res: Response;
  try {
    res = await fetch(`${FUNCTIONS_URL}/${fn}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "network", "Kon de server niet bereiken.");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, json.error ?? "unknown", json.message ?? "Er liep iets mis.");
  return json as T;
}

/** Maps SQL error codes from the admin functions to Flemish messages. */
export function adminErrorMessage(e: { message?: string; code?: string } | null): string {
  const m: Record<string, string> = {
    forbidden: "Alleen een admin mag dit.",
    event_full: "Dit moment is volzet. Verhoog eerst het maximum aantal plaatsen.",
    already_confirmed: "Deze speler heeft al een plaats.",
    already_registered: "Deze speler is al ingeschreven voor dat moment.",
    same_event: "De speler zit al in dat moment.",
    registration_not_found: "Die inschrijving bestaat niet meer.",
    event_not_found: "Dat moment bestaat niet.",
  };
  if (e?.message && m[e.message]) return m[e.message];
  if (e?.code === "42501") return "Daar heb je geen rechten voor.";
  return "Er liep iets mis. Probeer opnieuw.";
}
