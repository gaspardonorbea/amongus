// The four voice states as a small state machine. Pure code: used by the Edge
// Functions (which enforce it through LiveKit permissions) and by the browser
// (which only reflects it). Unit-tested in tests/unit.

export type VoiceMode = "normal" | "stage" | "emergency" | "paused";
export const VOICE_MODES: readonly VoiceMode[] = ["normal", "stage", "emergency", "paused"];
export type VoiceRole = "host" | "participant";

export function isVoiceMode(v: unknown): v is VoiceMode {
  return typeof v === "string" && (VOICE_MODES as readonly string[]).includes(v);
}

/** Allowed transitions. Ending an emergency always goes to the silent paused state. */
const NEXT: Record<VoiceMode, readonly VoiceMode[]> = {
  normal: ["stage", "emergency"],
  stage: ["normal", "emergency"],
  emergency: ["paused"],
  paused: ["normal", "stage", "emergency"],
};

export function nextModes(from: VoiceMode): readonly VoiceMode[] {
  return NEXT[from];
}

/** Re-applying the current mode is allowed (it re-syncs LiveKit permissions). */
export function canTransition(from: VoiceMode, to: VoiceMode): boolean {
  return from === to || NEXT[from].includes(to);
}

/** Who may publish audio in a mode. */
export function canSpeak(mode: VoiceMode, role: VoiceRole): boolean {
  switch (mode) {
    case "normal":
    case "emergency":
      return true;
    case "stage":
      return role === "host";
    case "paused":
      return false;
  }
}

/** Clients turn their own microphone on when the room enters this mode. */
export function autoUnmute(mode: VoiceMode): boolean {
  return mode === "emergency";
}

export type PublishSource = "microphone" | "camera";

export interface VoicePermissions {
  canPublish: boolean;
  canSubscribe: true;
  canPublishData: false;
  sources: PublishSource[];
}

export function voicePermissions(mode: VoiceMode, role: VoiceRole, camerasDisabled: boolean): VoicePermissions {
  const speak = canSpeak(mode, role);
  return {
    canPublish: speak,
    canSubscribe: true,
    canPublishData: false,
    sources: speak ? (camerasDisabled ? ["microphone"] : ["microphone", "camera"]) : [],
  };
}

export function roomName(eventId: string): string {
  return `event-${eventId}`;
}

export function hostIdentity(userId: string): string {
  return `host-${userId}`;
}

export function roleOfIdentity(identity: string): VoiceRole {
  return identity.startsWith("host-") ? "host" : "participant";
}

/** Room metadata written by the server; the browser reads the mode from it. */
export interface RoomMeta {
  mode: VoiceMode;
  cameras_disabled: boolean;
  updated_at: string;
}

export function parseRoomMeta(raw: string | undefined | null): RoomMeta | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (v && isVoiceMode(v.mode)) {
      return { mode: v.mode, cameras_disabled: Boolean(v.cameras_disabled), updated_at: String(v.updated_at ?? "") };
    }
  } catch {
    // ignore
  }
  return null;
}

/** Participant metadata: shown in the room (name, colour, photo, role). */
export interface ParticipantMeta {
  name: string;
  colour: string | null;
  avatar_path: string | null;
  role: VoiceRole;
  player_id?: string;
}

export function parseParticipantMeta(raw: string | undefined | null): ParticipantMeta | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (v && typeof v.name === "string") {
      return {
        name: v.name,
        colour: typeof v.colour === "string" ? v.colour : null,
        avatar_path: typeof v.avatar_path === "string" ? v.avatar_path : null,
        role: v.role === "host" ? "host" : "participant",
        player_id: typeof v.player_id === "string" ? v.player_id : undefined,
      };
    }
  } catch {
    // ignore
  }
  return null;
}
