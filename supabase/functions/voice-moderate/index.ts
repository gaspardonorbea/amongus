// POST /functions/v1/voice-moderate  (host or admin)
//   { event_id, action: "mute", identity }       mute one participant's microphone
//   { event_id, action: "mute_all" }             mute every participant (not the hosts)
//   { event_id, action: "remove", identity }     remove a participant from the call
//   { event_id, action: "cameras", disabled }    disable or enable all cameras (permissions)
import { adminClient, fail, json, readJson, serve } from "../_shared/http.ts";
import { hostContext } from "../_shared/hostEvent.ts";
import { applyMode, listParticipants, muteAudio, roomService } from "../_shared/voice.ts";
import { roleOfIdentity, roomName } from "../_shared/voicePolicy.ts";

serve(async (req) => {
  if (req.method !== "POST") return fail(req, 405, "method_not_allowed", "Use POST.");
  const body = await readJson(req);
  const ctx = await hostContext(req, body);
  if (ctx instanceof Response) return ctx;
  const action = body?.action;

  if (action === "cameras") {
    if (typeof body?.disabled !== "boolean") return fail(req, 400, "bad_request", "Ongeldige aanvraag.");
    const { error } = await adminClient().from("room_state")
      .update({ cameras_disabled: body.disabled, updated_by: ctx.staff.userId, updated_at: new Date().toISOString() })
      .eq("event_id", ctx.eventId);
    if (error) throw error;
    const n = await applyMode(ctx.eventId, ctx.mode, body.disabled);
    return json(req, 200, { cameras_disabled: body.disabled, participants_updated: n });
  }

  const people = await listParticipants(ctx.eventId);

  if (action === "mute_all") {
    let muted = 0;
    for (const p of people) if (roleOfIdentity(p.identity) === "participant") muted += await muteAudio(ctx.eventId, p);
    return json(req, 200, { muted });
  }

  if (action === "mute" || action === "remove") {
    const identity = body?.identity;
    if (typeof identity !== "string" || identity.length > 100) return fail(req, 400, "bad_request", "Ongeldige aanvraag.");
    const p = people.find((x) => x.identity === identity);
    if (!p) return fail(req, 404, "not_in_call", "Die speler zit niet (meer) in de call.");
    if (action === "mute") return json(req, 200, { muted: await muteAudio(ctx.eventId, p) });
    await roomService().removeParticipant(roomName(ctx.eventId), identity);
    return json(req, 200, { removed: identity });
  }

  return fail(req, 400, "bad_request", "Onbekende actie.");
});
