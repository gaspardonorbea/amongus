// POST /functions/v1/whoami  { player_id, token }
// Verifies a participant's stored token (after a refresh, or when opening a
// personal link) and returns the player with all their slots.
import { adminClient, envInt, fail, ipHash, json, rateLimit, readJson, serve, tooMany } from "../_shared/http.ts";
import { checkPlayerToken, loadPlayer, TOKEN_MESSAGES } from "../_shared/player.ts";
import { isUuid } from "../_shared/validation.ts";

serve(async (req) => {
  if (req.method !== "POST") return fail(req, 405, "method_not_allowed", "Use POST.");
  const body = await readJson(req);
  if (!body || !isUuid(body.player_id) || typeof body.token !== "string" || body.token.length > 200) {
    return fail(req, 400, "bad_request", "Ongeldige aanvraag.");
  }

  const window = 600;
  const ip = await ipHash(req);
  if (!(await rateLimit(`whoami:ip:${ip}`, envInt("WHOAMI_RATE_LIMIT", 300), window))) {
    return tooMany(req, window);
  }

  const sb = adminClient();
  const check = await checkPlayerToken(sb, body.player_id, body.token);
  if (check !== "ok") {
    const [status, code, message] = TOKEN_MESSAGES[check];
    return fail(req, status, code, message);
  }
  return json(req, 200, await loadPlayer(sb, body.player_id));
});
