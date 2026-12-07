// POST /functions/v1/admin  (staff JWT required; actions below are admin-only)
//   { action: "add_player", nickname, colour?, note?, event_ids: [] }  -> player + one-time player code
//   { action: "reset_code", player_id }                                  -> new one-time player code
//   { action: "remove_player", player_id }                               -> deletes player, slots and photo
// Everything else (events, announcements, promote, move, remove one slot) runs
// straight from the browser under RLS / role-checked SQL functions.
import { adminClient, fail, json, readJson, serve } from "../_shared/http.ts";
import { codeHash, newAccessToken, newPlayerCode, tokenHash } from "../_shared/crypto.ts";
import { formatPlayerCode, isUuid, normaliseColour, normaliseNickname, normaliseNote } from "../_shared/validation.ts";
import { staffFromRequest } from "../_shared/staff.ts";

const MESSAGES: Record<string, [number, string]> = {
  nickname_required: [400, "Geef een bijnaam in."],
  nickname_too_short: [400, "De bijnaam moet minstens 2 tekens hebben."],
  nickname_too_long: [400, "De bijnaam mag maximaal 20 tekens hebben."],
  nickname_invalid_chars: [400, "Gebruik enkel letters, cijfers, spaties en _ . - '."],
  colour_invalid: [400, "Die kleur bestaat niet."],
  note_invalid: [400, "De notitie is ongeldig."],
  note_too_long: [400, "De notitie mag maximaal 500 tekens hebben."],
  event_required: [400, "Kies minstens één speelmoment."],
  event_not_found: [404, "Dat speelmoment bestaat niet."],
  registration_closed: [409, "Voor dat moment zijn de inschrijvingen gesloten. Open ze even, of voeg de speler toe aan een ander moment."],
  nickname_taken: [409, "Die bijnaam is al in gebruik."],
};
const err = (req: Request, code: string) => {
  const [s, m] = MESSAGES[code] ?? [400, "Ongeldige aanvraag."];
  return fail(req, s, code, m);
};

serve(async (req) => {
  if (req.method !== "POST") return fail(req, 405, "method_not_allowed", "Use POST.");
  const staff = await staffFromRequest(req);
  if (!staff) return fail(req, 401, "not_staff", "Log in als admin.");
  if (staff.role !== "admin") return fail(req, 403, "forbidden", "Alleen een admin mag dit.");

  const body = await readJson(req);
  if (!body) return fail(req, 400, "bad_request", "Ongeldige aanvraag.");
  const sb = adminClient();

  if (body.action === "add_player") {
    const nickname = normaliseNickname(body.nickname);
    if (!nickname.ok) return err(req, nickname.error);
    const colour = normaliseColour(body.colour ?? null);
    if (!colour.ok) return err(req, colour.error);
    const note = normaliseNote(body.note ?? null);
    if (!note.ok) return err(req, note.error);
    const ids = Array.isArray(body.event_ids) ? [...new Set(body.event_ids.map(String))] : [];
    if (ids.length === 0) return err(req, "event_required");
    if (ids.length > 20 || !ids.every(isUuid)) return fail(req, 400, "bad_request", "Ongeldige aanvraag.");

    const id = crypto.randomUUID();
    const code = newPlayerCode();
    const [tHash, cHash] = await Promise.all([tokenHash(newAccessToken()), codeHash(id, code)]);
    const { data, error } = await sb.rpc("register_player", {
      p_player_id: id, p_display_name: nickname.value, p_colour: colour.value, p_avatar_path: null,
      p_note: note.value, p_token_hash: tHash, p_code_hash: cHash, p_ip_hash: null, p_event_ids: ids,
    });
    if (error) {
      if (MESSAGES[error.message]) return err(req, error.message);
      throw error;
    }
    return json(req, 201, { player_id: id, display_name: nickname.value, player_code: formatPlayerCode(code), registrations: data });
  }

  if (!isUuid(body.player_id)) return fail(req, 400, "bad_request", "Ongeldige aanvraag.");
  const { data: player } = await sb.from("players").select("id,display_name,avatar_path").eq("id", body.player_id).maybeSingle();
  if (!player) return fail(req, 404, "player_not_found", "Die speler bestaat niet (meer).");

  if (body.action === "reset_code") {
    // New code only; devices that are already signed in keep working.
    const code = newPlayerCode();
    const { error } = await sb.from("player_private").update({ code_hash: await codeHash(player.id, code) }).eq("player_id", player.id);
    if (error) throw error;
    return json(req, 200, { player_id: player.id, display_name: player.display_name, player_code: formatPlayerCode(code) });
  }

  if (body.action === "remove_player") {
    const { error } = await sb.from("players").delete().eq("id", player.id);
    if (error) throw error;
    if (player.avatar_path) await sb.storage.from("avatars").remove([player.avatar_path]);
    return json(req, 200, { removed: player.id });
  }

  return fail(req, 400, "bad_request", "Onbekende actie.");
});
