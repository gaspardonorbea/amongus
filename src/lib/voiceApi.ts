// Voice calls to our Edge Functions. The browser never changes permissions
// itself: it asks the server, which tells LiveKit.
import { FUNCTIONS_URL, staffSupabase } from "./supabase";
import { ApiError } from "./api";
import { staffCall } from "./staff";
import type { VoiceMode, VoiceRole } from "../../supabase/functions/_shared/voicePolicy";

export interface VoiceToken {
  url: string;
  token: string;
  identity: string;
  room: string;
  role: VoiceRole;
  mode: VoiceMode;
  cameras_disabled: boolean;
}

export type VoiceAuth =
  | { kind: "player"; playerId: string; token: string }
  | { kind: "staff" };

/** A fresh, short-lived LiveKit token. Called on every (re)connect. */
export async function fetchVoiceToken(eventId: string, auth: VoiceAuth): Promise<VoiceToken> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string,
  };
  const body: Record<string, string> = { event_id: eventId };
  if (auth.kind === "player") {
    body.player_id = auth.playerId;
    body.token = auth.token;
  } else {
    const { data } = await staffSupabase.auth.getSession();
    if (!data.session) throw new ApiError(401, "not_staff", "Je bent niet meer ingelogd.");
    headers.Authorization = `Bearer ${data.session.access_token}`;
  }
  let res: Response;
  try {
    res = await fetch(`${FUNCTIONS_URL}/voice-token`, { method: "POST", headers, body: JSON.stringify(body) });
  } catch {
    throw new ApiError(0, "network", "Kon de server niet bereiken. Controleer je verbinding.");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, json.error ?? "unknown", json.message ?? "Er liep iets mis.");
  return json as VoiceToken;
}

export const setVoiceMode = (eventId: string, mode: VoiceMode) =>
  staffCall<{ mode: VoiceMode }>("voice-mode", { event_id: eventId, mode });

export const moderate = (eventId: string, body: { action: "mute" | "remove"; identity: string } | { action: "mute_all" } | { action: "cameras"; disabled: boolean }) =>
  staffCall<Record<string, unknown>>("voice-moderate", { event_id: eventId, ...body });
