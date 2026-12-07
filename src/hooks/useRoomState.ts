// The room's current voice mode from room_state, live via Realtime. Used
// before joining the call and for the host panel; inside the call the
// LiveKit room metadata is used as well.
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isVoiceMode, type VoiceMode } from "../../supabase/functions/_shared/voicePolicy";

export function useRoomState(sb: SupabaseClient, eventId: string) {
  const [state, setState] = useState<{ mode: VoiceMode; cameras_disabled: boolean } | null>(null);
  useEffect(() => {
    let alive = true;
    const apply = (row: { mode?: unknown; cameras_disabled?: unknown } | null) => {
      if (alive && row && isVoiceMode(row.mode)) setState({ mode: row.mode, cameras_disabled: Boolean(row.cameras_disabled) });
    };
    const load = () => sb.from("room_state").select("mode,cameras_disabled").eq("event_id", eventId).maybeSingle().then(({ data }) => apply(data));
    void load();
    const ch = sb.channel(`room-state-${eventId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "room_state", filter: `event_id=eq.${eventId}` }, (p) => apply(p.new as never))
      .subscribe((s) => {
        if (s === "SUBSCRIBED") void load();
      });
    return () => {
      alive = false;
      void sb.removeChannel(ch);
    };
  }, [sb, eventId]);
  return state;
}
