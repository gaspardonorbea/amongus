// POST /functions/v1/register (multipart/form-data)
//   fields: event_id (repeat for several slots), nickname, colour?, note?, invite_code?, avatar? (file)
// GET  /functions/v1/register -> { invite_code_required }
//
// Creates a player and signs them up for one or more slots. Participants have
// no accounts: the response carries a one-time access token and player code;
// only their SHA-256 hashes are stored (player_private). A full slot puts the
// player on that slot's waiting list; the response says which happened.
import {
  adminClient, envInt, fail, ipHash, json, rateLimit, serve, tooMany,
} from "../_shared/http.ts";
import { codeHash, newAccessToken, newPlayerCode, safeEqual, sha256Hex, tokenHash } from "../_shared/crypto.ts";
import {
  AVATAR_MAX_BYTES, formatPlayerCode, IMAGE_MIME, isUuid, normaliseColour, normaliseNickname,
  normaliseNote, sniffImage,
} from "../_shared/validation.ts";

const MAX_BODY_BYTES = 700 * 1024;

const MESSAGES: Record<string, [number, string]> = {
  nickname_required: [400, "Geef een bijnaam in."],
  nickname_too_short: [400, "Je bijnaam moet minstens 2 tekens hebben."],
  nickname_too_long: [400, "Je bijnaam mag maximaal 20 tekens hebben."],
  nickname_invalid_chars: [400, "Gebruik enkel letters, cijfers, spaties en _ . - ' en begin met een letter of cijfer."],
  colour_invalid: [400, "Die kleur bestaat niet."],
  note_invalid: [400, "De notitie is ongeldig."],
  note_too_long: [400, "De notitie mag maximaal 500 tekens hebben."],
  event_not_found: [404, "Dat speelmoment bestaat niet (meer)."],
  registration_closed: [409, "De inschrijvingen voor dit moment zijn gesloten."],
  nickname_taken: [409, "Iemand heeft zich al met die bijnaam ingeschreven. Kies een andere, of gebruik Terug binnen als jij het bent."],
  event_required: [400, "Kies minstens één speelmoment."],
};

function err(req: Request, code: string) {
  const [status, message] = MESSAGES[code] ?? [400, "Ongeldige aanvraag."];
  return fail(req, status, code, message);
}

serve(async (req) => {
  if (req.method === "GET") {
    return json(req, 200, { invite_code_required: Boolean(Deno.env.get("REGISTRATION_INVITE_CODE")) });
  }
  if (req.method !== "POST") return fail(req, 405, "method_not_allowed", "Use POST.");

  const length = Number(req.headers.get("content-length") ?? "0");
  if (length > MAX_BODY_BYTES) return fail(req, 413, "too_large", "De upload is te groot.");

  // Rate limit per hashed IP before doing any real work.
  const ip = await ipHash(req);
  const window = envInt("REGISTER_RATE_WINDOW_SECONDS", 600);
  if (!(await rateLimit(`register:ip:${ip}`, envInt("REGISTER_RATE_LIMIT", 20), window))) {
    return tooMany(req, window);
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(req, 400, "bad_request", "Ongeldige aanvraag.");
  }

  // Invite code (optional, site-wide).
  const expected = Deno.env.get("REGISTRATION_INVITE_CODE");
  if (expected) {
    const given = String(form.get("invite_code") ?? "").trim();
    const [a, b] = await Promise.all([sha256Hex(given.toLowerCase()), sha256Hex(expected.trim().toLowerCase())]);
    if (!given || !safeEqual(a, b)) {
      return fail(req, 403, "invite_code_invalid", "Die uitnodigingscode klopt niet. Vraag de code aan de host.");
    }
  }

  const eventIds = [...new Set(form.getAll("event_id").map(String))];
  if (eventIds.length === 0) return err(req, "event_required");
  if (eventIds.length > 20 || !eventIds.every(isUuid)) return fail(req, 400, "bad_request", "Ongeldige aanvraag.");
  const nickname = normaliseNickname(form.get("nickname"));
  if (!nickname.ok) return err(req, nickname.error);
  const colour = normaliseColour(form.get("colour"));
  if (!colour.ok) return err(req, colour.error);
  const note = normaliseNote(form.get("note"));
  if (!note.ok) return err(req, note.error);

  const id = crypto.randomUUID();

  // Avatar: validated by size and magic bytes, stored by the service role.
  let avatarPath: string | null = null;
  let avatarBytes: Uint8Array | null = null;
  let avatarKind: keyof typeof IMAGE_MIME | null = null;
  const avatar = form.get("avatar");
  if (avatar instanceof File && avatar.size > 0) {
    if (avatar.size > AVATAR_MAX_BYTES) {
      return fail(req, 413, "avatar_too_large", "De profielfoto mag maximaal 512 KB zijn.");
    }
    avatarBytes = new Uint8Array(await avatar.arrayBuffer());
    avatarKind = sniffImage(avatarBytes);
    if (!avatarKind) {
      return fail(req, 415, "avatar_invalid", "De profielfoto moet een JPEG-, PNG- of WebP-afbeelding zijn.");
    }
    avatarPath = `${id}.${avatarKind}`;
  }

  const sb = adminClient();

  // Cheap pre-checks for friendly errors before uploading anything. The SQL
  // function re-checks everything inside a transaction with the event locked.
  const { data: evs, error: evErr } = await sb.from("events").select("id,status,registration_open").in("id", eventIds);
  if (evErr) throw evErr;
  for (const id of eventIds) {
    const ev = evs?.find((e) => e.id === id);
    if (!ev || ev.status === "draft") return err(req, "event_not_found");
    if (!ev.registration_open || !["open", "live"].includes(ev.status)) return err(req, "registration_closed");
  }

  if (avatarBytes && avatarKind && avatarPath) {
    const { error } = await sb.storage.from("avatars").upload(avatarPath, avatarBytes, {
      contentType: IMAGE_MIME[avatarKind],
      upsert: false,
      cacheControl: "31536000",
    });
    if (error) {
      console.error("avatar upload failed", error);
      return fail(req, 502, "avatar_upload_failed", "We konden je profielfoto niet opslaan. Probeer opnieuw, of schrijf je in zonder foto.");
    }
  }

  const accessToken = newAccessToken();
  const playerCode = newPlayerCode();
  const [tHash, cHash] = await Promise.all([tokenHash(accessToken), codeHash(id, playerCode)]);

  const { data, error } = await sb.rpc("register_player", {
    p_player_id: id,
    p_display_name: nickname.value,
    p_colour: colour.value,
    p_avatar_path: avatarPath,
    p_note: note.value,
    p_token_hash: tHash,
    p_code_hash: cHash,
    p_ip_hash: ip,
    p_event_ids: eventIds,
  });

  if (error) {
    if (avatarPath) await sb.storage.from("avatars").remove([avatarPath]);
    if (error.message && MESSAGES[error.message]) return err(req, error.message);
    throw error;
  }

  return json(req, 201, {
    player_id: id,
    display_name: nickname.value,
    colour: colour.value,
    avatar_path: avatarPath,
    registrations: data,
    access_token: accessToken,
    player_code: formatPlayerCode(playerCode),
  });
});
