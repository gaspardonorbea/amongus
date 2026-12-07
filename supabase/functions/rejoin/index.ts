// POST /functions/v1/rejoin  { nickname, player_code }
// Restores access on another device. Issues a fresh access token; the old
// token stops working (so a leaked personal link can be killed this way).
import { adminClient, envInt, fail, ipHash, json, rateLimit, readJson, serve, tooMany } from "../_shared/http.ts";
import { codeHash, newAccessToken, safeEqual, tokenHash } from "../_shared/crypto.ts";
import { nameKey, normaliseNickname, normalisePlayerCode } from "../_shared/validation.ts";

const WRONG = "Die bijnaam en spelerscode horen bij geen enkele inschrijving.";

serve(async (req) => {
  if (req.method !== "POST") return fail(req, 405, "method_not_allowed", "Use POST.");
  const body = await readJson(req);
  if (!body) return fail(req, 400, "bad_request", "Ongeldige aanvraag.");

  const window = envInt("REJOIN_RATE_WINDOW_SECONDS", 900);
  const ip = await ipHash(req);
  if (!(await rateLimit(`rejoin:ip:${ip}`, envInt("REJOIN_RATE_LIMIT_IP", 20), window))) {
    return tooMany(req, window);
  }

  const nickname = normaliseNickname(body.nickname);
  const code = normalisePlayerCode(body.player_code);
  if (!nickname.ok || !code) return fail(req, 401, "invalid_credentials", WRONG);

  const key = nameKey(nickname.value);
  // Per-nickname limit stops spreading a brute force over many IPs.
  if (!(await rateLimit(`rejoin:name:${key}`, envInt("REJOIN_RATE_LIMIT_NAME", 8), window))) {
    return tooMany(req, window);
  }

  const sb = adminClient();
  const { data: player } = await sb.from("players")
    .select("id,display_name").eq("name_key", key).maybeSingle();
  // Always hash, even when the nickname does not exist, to keep timing similar.
  const candidate = await codeHash(player?.id ?? "00000000-0000-0000-0000-000000000000", code);
  if (!player) return fail(req, 401, "invalid_credentials", WRONG);

  const { data: priv } = await sb.from("player_private")
    .select("code_hash").eq("player_id", player.id).maybeSingle();
  if (!priv || !safeEqual(priv.code_hash, candidate)) {
    return fail(req, 401, "invalid_credentials", WRONG);
  }

  const accessToken = newAccessToken();
  const { error } = await sb.from("player_private")
    .update({ token_hash: await tokenHash(accessToken) })
    .eq("player_id", player.id);
  if (error) throw error;

  return json(req, 200, {
    player_id: player.id,
    display_name: player.display_name,
    access_token: accessToken,
  });
});
