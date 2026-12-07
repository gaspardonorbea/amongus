// Player lookups shared by whoami and moments (service role, server only).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { safeEqual, tokenHash } from "./crypto.ts";

export const PLAYER_COLUMNS = "id,display_name,colour,avatar_path,created_at";

export type TokenCheck = "ok" | "not_found" | "invalid";

/** Verifies a participant bearer token against the stored hash. */
export async function checkPlayerToken(sb: SupabaseClient, playerId: string, token: string): Promise<TokenCheck> {
  const { data, error } = await sb.from("player_private").select("token_hash").eq("player_id", playerId).maybeSingle();
  if (error) throw error;
  if (!data) return "not_found";
  return safeEqual(data.token_hash, await tokenHash(token)) ? "ok" : "invalid";
}

/** The player with every slot they signed up for, plus waiting positions. */
export async function loadPlayer(sb: SupabaseClient, playerId: string) {
  const [{ data: player, error: pErr }, { data: regs, error: rErr }] = await Promise.all([
    sb.from("players").select(PLAYER_COLUMNS).eq("id", playerId).single(),
    sb.from("registrations")
      .select("id,event_id,status,created_at,promoted_at,event:events(id,title,starts_at,ends_at,status,registration_open)")
      .eq("player_id", playerId),
  ]);
  if (pErr) throw pErr;
  if (rErr) throw rErr;
  const registrations = await Promise.all((regs ?? []).map(async (r) => {
    if (r.status !== "waiting") return { ...r, waiting_position: null };
    const { data } = await sb.rpc("waiting_position", { p_registration_id: r.id });
    return { ...r, waiting_position: data ?? null };
  }));
  registrations.sort((a, b) =>
    String((a.event as { starts_at?: string } | null)?.starts_at).localeCompare(String((b.event as { starts_at?: string } | null)?.starts_at)));
  return { player, registrations };
}

export const TOKEN_MESSAGES = {
  not_found: [404, "player_not_found", "Deze inschrijving bestaat niet meer. Misschien heeft een admin ze verwijderd."],
  invalid: [401, "invalid_token", "Dit toestel heeft geen geldige toegang meer. Gebruik Terug binnen met je spelerscode."],
} as const;
