// Calls to our Edge Functions. Participant writes never go to tables directly.
import { FUNCTIONS_URL, supabase } from "./supabase";
import type { EventRow, Player, Registration, RegistrationStatus } from "./types";

const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function call<T>(name: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${FUNCTIONS_URL}/${name}`, {
      ...init,
      headers: { apikey: anonKey, ...(init.headers ?? {}) },
    });
  } catch {
    throw new ApiError(0, "network", "Kon de server niet bereiken. Controleer je verbinding en probeer opnieuw.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, body.error ?? "unknown", body.message ?? "Er liep iets mis.");
  }
  return body as T;
}

export interface RegisteredSlot {
  registration_id: string;
  event_id: string;
  status: RegistrationStatus;
  waiting_position: number | null;
}

export interface RegisterResult {
  player_id: string;
  display_name: string;
  colour: string | null;
  avatar_path: string | null;
  registrations: RegisteredSlot[];
  access_token: string;
  player_code: string;
}

export interface RegisterInput {
  eventIds: string[];
  nickname: string;
  colour: string | null;
  note: string;
  inviteCode: string;
  avatar: Blob | null;
}

export function register(input: RegisterInput): Promise<RegisterResult> {
  const form = new FormData();
  for (const id of input.eventIds) form.append("event_id", id);
  form.set("nickname", input.nickname);
  if (input.colour) form.set("colour", input.colour);
  if (input.note.trim()) form.set("note", input.note);
  if (input.inviteCode.trim()) form.set("invite_code", input.inviteCode);
  if (input.avatar) {
    const ext = input.avatar.type === "image/webp" ? "webp" : input.avatar.type === "image/png" ? "png" : "jpg";
    form.set("avatar", input.avatar, `avatar.${ext}`);
  }
  return call<RegisterResult>("register", { method: "POST", body: form });
}

export function registrationConfig(): Promise<{ invite_code_required: boolean }> {
  return call("register", { method: "GET" });
}

export interface MySlot extends Registration {
  event: Pick<EventRow, "id" | "title" | "starts_at" | "ends_at" | "status" | "registration_open"> | null;
  waiting_position: number | null;
}

export interface WhoAmI {
  player: Player;
  registrations: MySlot[];
}

function postJson<T>(name: string, body: unknown): Promise<T> {
  return call<T>(name, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function whoami(playerId: string, token: string): Promise<WhoAmI> {
  return postJson("whoami", { player_id: playerId, token });
}

/** Add a slot ("join") or sign out of one ("leave"). Returns the fresh state. */
export function changeMoment(playerId: string, token: string, action: "join" | "leave", eventId: string): Promise<WhoAmI> {
  return postJson("moments", { player_id: playerId, token, action, event_id: eventId });
}

export interface RejoinResult {
  player_id: string;
  display_name: string;
  access_token: string;
}

export function rejoin(nickname: string, playerCode: string): Promise<RejoinResult> {
  return postJson("rejoin", { nickname, player_code: playerCode });
}

export { supabase };
