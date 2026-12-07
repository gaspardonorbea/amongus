// LiveKit server side (Deno only). The API secret lives only in Edge Function
// secrets. Every permission change is made here, never by the browser.
import {
  AccessToken, type ParticipantInfo, RoomServiceClient, TrackSource, TrackType,
} from "npm:livekit-server-sdk@2.20.1";
import { requireEnv } from "./http.ts";
import {
  type ParticipantMeta, type RoomMeta, roleOfIdentity, roomName, type VoiceMode, voicePermissions, type VoiceRole,
} from "./voicePolicy.ts";

export const TOKEN_TTL_SECONDS = 600;

/** Public WebSocket URL the browser connects to (wss://…). */
export function livekitUrl(): string {
  return requireEnv("LIVEKIT_URL");
}

/** HTTP base for the server API. Defaults to LIVEKIT_URL with ws → http. */
function livekitApiUrl(): string {
  return Deno.env.get("LIVEKIT_API_URL") || livekitUrl().replace(/^ws/, "http");
}

let svc: RoomServiceClient | null = null;
export function roomService(): RoomServiceClient {
  svc ??= new RoomServiceClient(livekitApiUrl(), requireEnv("LIVEKIT_API_KEY"), requireEnv("LIVEKIT_API_SECRET"));
  return svc;
}

function sourcesFor(mode: VoiceMode, role: VoiceRole, camerasDisabled: boolean): TrackSource[] {
  return voicePermissions(mode, role, camerasDisabled).sources.map((s) =>
    s === "camera" ? TrackSource.CAMERA : TrackSource.MICROPHONE
  );
}

export async function issueToken(opts: {
  eventId: string;
  identity: string;
  meta: ParticipantMeta;
  mode: VoiceMode;
  camerasDisabled: boolean;
}): Promise<string> {
  const role = opts.meta.role;
  const p = voicePermissions(opts.mode, role, opts.camerasDisabled);
  const at = new AccessToken(requireEnv("LIVEKIT_API_KEY"), requireEnv("LIVEKIT_API_SECRET"), {
    identity: opts.identity,
    name: opts.meta.name,
    metadata: JSON.stringify(opts.meta),
    ttl: TOKEN_TTL_SECONDS,
  });
  at.addGrant({
    room: roomName(opts.eventId),
    roomJoin: true,
    canSubscribe: true,
    canPublish: p.canPublish,
    canPublishSources: sourcesFor(opts.mode, role, opts.camerasDisabled),
    canPublishData: false,
    canUpdateOwnMetadata: false,
    roomAdmin: role === "host",
  });
  return await at.toJwt();
}

function isNotFound(e: unknown): boolean {
  const x = e as { message?: string; code?: string; status?: number };
  const s = `${String(e)} ${x?.code ?? ""} ${x?.message ?? ""}`.toLowerCase();
  return x?.status === 404 || s.includes("not found") || s.includes("not_found") || s.includes("does not exist");
}

/** Participants currently in the room ([] when the room does not exist yet). */
export async function listParticipants(eventId: string): Promise<ParticipantInfo[]> {
  try {
    return await roomService().listParticipants(roomName(eventId));
  } catch (e) {
    if (isNotFound(e)) return [];
    throw e;
  }
}

export async function muteAudio(eventId: string, p: ParticipantInfo): Promise<number> {
  let n = 0;
  for (const t of p.tracks) {
    if (t.type === TrackType.AUDIO && !t.muted) {
      await roomService().mutePublishedTrack(roomName(eventId), p.identity, t.sid, true);
      n++;
    }
  }
  return n;
}

/**
 * Applies a mode to everyone in the room: permissions first (revoking
 * canPublish makes LiveKit unpublish the tracks), then the room metadata that
 * the browsers read. Returns the number of participants updated.
 */
export async function applyMode(eventId: string, mode: VoiceMode, camerasDisabled: boolean): Promise<number> {
  const room = roomName(eventId);
  const people = await listParticipants(eventId);
  await Promise.all(people.map(async (p) => {
    const role = roleOfIdentity(p.identity);
    const perm = voicePermissions(mode, role, camerasDisabled);
    if (!perm.canPublish) await muteAudio(eventId, p).catch(() => {});
    await roomService().updateParticipant(room, p.identity, {
      permission: {
        canSubscribe: true,
        canPublish: perm.canPublish,
        canPublishData: false,
        canPublishSources: sourcesFor(mode, role, camerasDisabled),
        canUpdateMetadata: false,
      },
    });
  }));
  await writeRoomMeta(eventId, { mode, cameras_disabled: camerasDisabled, updated_at: new Date().toISOString() });
  return people.length;
}

/** Creates the room if needed and stores the current mode in its metadata. */
export async function writeRoomMeta(eventId: string, meta: RoomMeta): Promise<void> {
  const room = roomName(eventId);
  const metadata = JSON.stringify(meta);
  try {
    await roomService().updateRoomMetadata(room, metadata);
  } catch (e) {
    if (!isNotFound(e)) throw e;
    await roomService().createRoom({ name: room, emptyTimeout: 600, metadata });
  }
}
