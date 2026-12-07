// POST /functions/v1/voice-token
//   participant: { event_id, player_id, token }
//   host/admin:  { event_id } with the staff Supabase JWT in Authorization
// Checks who you are and whether you may enter, reads the current mode from
// room_state and returns a short-lived LiveKit token whose grants match it.
// The browser asks for a new token on every (re)connect, so a reconnect can
// never bypass the current mode.
import { adminClient, envInt, fail, ipHash, json, rateLimit, readJson, serve, tooMany } from "../_shared/http.ts";
import { checkPlayerToken, TOKEN_MESSAGES } from "../_shared/player.ts";
import { staffFromRequest } from "../_shared/staff.ts";
import { isUuid } from "../_shared/validation.ts";
import { issueToken, livekitUrl, writeRoomMeta } from "../_shared/voice.ts";
import { hostIdentity, isVoiceMode, type ParticipantMeta, roomName, type VoiceMode } from "../_shared/voicePolicy.ts";

serve(async (req) => {
  if (req.method !== "POST") return fail(req, 405, "method_not_allowed", "Use POST.");
  const body = await readJson(req);
  if (!body || !isUuid(body.event_id)) return fail(req, 400, "bad_request", "Ongeldige aanvraag.");
  const eventId = body.event_id;

  const window = 600;
  const ip = await ipHash(req);
  if (!(await rateLimit(`voice:ip:${ip}`, envInt("VOICE_RATE_LIMIT", 120), window))) return tooMany(req, window);

  const sb = adminClient();
  const { data: event } = await sb.from("events").select("id,title,status").eq("id", eventId).maybeSingle();
  if (!event) return fail(req, 404, "event_not_found", "Dat speelmoment bestaat niet.");

  let identity: string;
  let meta: ParticipantMeta;

  const staff = typeof body.player_id === "string" ? null : await staffFromRequest(req);
  if (staff) {
    const { data: row } = await sb.from("admin_users").select("display_name").eq("user_id", staff.userId).single();
    identity = hostIdentity(staff.userId);
    meta = { name: row?.display_name ?? "Host", colour: null, avatar_path: null, role: "host" };
  } else {
    if (!isUuid(body.player_id) || typeof body.token !== "string" || body.token.length > 200) {
      return fail(req, 401, "not_allowed", "Log in als host, of open de room vanaf je eigen toestel.");
    }
    const check = await checkPlayerToken(sb, body.player_id, body.token);
    if (check !== "ok") {
      const [status, code, message] = TOKEN_MESSAGES[check];
      return fail(req, status, code, message);
    }
    const { data: reg } = await sb.from("registrations").select("id,status")
      .eq("event_id", eventId).eq("player_id", body.player_id).maybeSingle();
    if (!reg) return fail(req, 403, "not_registered", "Je bent niet ingeschreven voor dit moment.");
    if (reg.status !== "confirmed") {
      return fail(req, 403, "waiting_list", "Je staat op de wachtlijst. Alleen spelers met een plaats kunnen de room in.");
    }
    if (event.status !== "live") {
      return fail(req, 403, "not_live", "De room gaat open zodra de host het moment live zet.");
    }
    const { data: player } = await sb.from("players").select("display_name,colour,avatar_path").eq("id", body.player_id).single();
    identity = reg.id;
    meta = {
      name: player?.display_name ?? "Speler",
      colour: player?.colour ?? null,
      avatar_path: player?.avatar_path ?? null,
      role: "participant",
      player_id: body.player_id,
    };
  }

  const { data: state } = await sb.from("room_state").select("mode,cameras_disabled").eq("event_id", eventId).maybeSingle();
  const mode: VoiceMode = isVoiceMode(state?.mode) ? state.mode : "normal";
  const camerasDisabled = Boolean(state?.cameras_disabled);

  // Keep the room's metadata in step with room_state before anyone joins.
  await writeRoomMeta(eventId, { mode, cameras_disabled: camerasDisabled, updated_at: new Date().toISOString() });

  const token = await issueToken({ eventId, identity, meta, mode, camerasDisabled });
  return json(req, 200, {
    url: livekitUrl(), token, identity, room: roomName(eventId), role: meta.role, mode, cameras_disabled: camerasDisabled,
  });
});
