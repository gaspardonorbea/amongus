// Shared checks for the host-only voice functions.
import { adminClient, fail } from "./http.ts";
import { type Staff, staffFromRequest } from "./staff.ts";
import { isUuid } from "./validation.ts";
import { isVoiceMode, type VoiceMode } from "./voicePolicy.ts";

export interface HostContext {
  staff: Staff;
  eventId: string;
  mode: VoiceMode;
  camerasDisabled: boolean;
}

/** Returns the context, or a Response to send back as-is. */
export async function hostContext(req: Request, body: Record<string, unknown> | null): Promise<HostContext | Response> {
  const staff = await staffFromRequest(req);
  if (!staff) return fail(req, 401, "not_staff", "Log in als host of admin.");
  if (!body || !isUuid(body.event_id)) return fail(req, 400, "bad_request", "Ongeldige aanvraag.");
  const { data: state, error } = await adminClient().from("room_state").select("mode,cameras_disabled")
    .eq("event_id", body.event_id).maybeSingle();
  if (error) throw error;
  if (!state) return fail(req, 404, "event_not_found", "Dat speelmoment bestaat niet.");
  return {
    staff,
    eventId: body.event_id,
    mode: isVoiceMode(state.mode) ? state.mode : "normal",
    camerasDisabled: Boolean(state.cameras_disabled),
  };
}
