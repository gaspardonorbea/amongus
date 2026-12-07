// POST /functions/v1/moments  { player_id, token, action: "join" | "leave", event_id }
// Lets a signed-up player add another slot or sign out of one.
import { adminClient, envInt, fail, ipHash, json, rateLimit, readJson, serve, tooMany } from "../_shared/http.ts";
import { checkPlayerToken, loadPlayer, TOKEN_MESSAGES } from "../_shared/player.ts";
import { isUuid } from "../_shared/validation.ts";

const MESSAGES: Record<string, [number, string]> = {
  event_not_found: [404, "Dat speelmoment bestaat niet (meer)."],
  registration_closed: [409, "De inschrijvingen voor dit moment zijn gesloten."],
  already_registered: [409, "Je bent al ingeschreven voor dit moment."],
  not_registered: [409, "Je bent niet ingeschreven voor dit moment."],
  event_finished: [409, "Dit moment is al voorbij."],
  last_registration: [409, "Dit is je enige moment. Wil je helemaal uitschrijven? Vraag het aan de host."],
  player_not_found: [404, "Deze inschrijving bestaat niet meer."],
};

serve(async (req) => {
  if (req.method !== "POST") return fail(req, 405, "method_not_allowed", "Use POST.");
  const body = await readJson(req);
  if (
    !body || !isUuid(body.player_id) || !isUuid(body.event_id) ||
    typeof body.token !== "string" || body.token.length > 200 ||
    (body.action !== "join" && body.action !== "leave")
  ) {
    return fail(req, 400, "bad_request", "Ongeldige aanvraag.");
  }

  const window = 600;
  const ip = await ipHash(req);
  if (!(await rateLimit(`moments:ip:${ip}`, envInt("MOMENTS_RATE_LIMIT", 60), window))) {
    return tooMany(req, window);
  }

  const sb = adminClient();
  const check = await checkPlayerToken(sb, body.player_id, body.token);
  if (check !== "ok") {
    const [status, code, message] = TOKEN_MESSAGES[check];
    return fail(req, status, code, message);
  }

  const { error } = body.action === "join"
    ? await sb.rpc("join_event", { p_player_id: body.player_id, p_event_id: body.event_id })
    : await sb.rpc("leave_event", { p_player_id: body.player_id, p_event_id: body.event_id });
  if (error) {
    const m = MESSAGES[error.message];
    if (m) return fail(req, m[0], error.message, m[1]);
    throw error;
  }
  return json(req, 200, await loadPlayer(sb, body.player_id));
});
