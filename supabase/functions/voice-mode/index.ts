// POST /functions/v1/voice-mode  { event_id, mode }   (host or admin)
// Moves the room through the state machine: stores the mode in room_state,
// then changes every participant's LiveKit permissions, then the room
// metadata. Ending an emergency means mode "paused".
import { adminClient, fail, json, readJson, serve } from "../_shared/http.ts";
import { hostContext } from "../_shared/hostEvent.ts";
import { applyMode } from "../_shared/voice.ts";
import { canTransition, isVoiceMode } from "../_shared/voicePolicy.ts";

serve(async (req) => {
  if (req.method !== "POST") return fail(req, 405, "method_not_allowed", "Use POST.");
  const body = await readJson(req);
  const ctx = await hostContext(req, body);
  if (ctx instanceof Response) return ctx;
  const mode = body?.mode;
  if (!isVoiceMode(mode)) return fail(req, 400, "bad_request", "Onbekende stand.");
  if (!canTransition(ctx.mode, mode)) {
    return fail(req, 409, "bad_transition", ctx.mode === "emergency"
      ? "Beëindig eerst de noodvergadering."
      : "Die overgang kan niet.");
  }

  const { error } = await adminClient().from("room_state")
    .update({ mode, updated_by: ctx.staff.userId, updated_at: new Date().toISOString() })
    .eq("event_id", ctx.eventId);
  if (error) throw error;

  const updated = await applyMode(ctx.eventId, mode, ctx.camerasDisabled);
  return json(req, 200, { mode, cameras_disabled: ctx.camerasDisabled, participants_updated: updated });
});
