import { describe, expect, it } from "vitest";
import {
  autoUnmute, canSpeak, canTransition, nextModes, parseParticipantMeta, parseRoomMeta, roleOfIdentity, voicePermissions,
} from "../../supabase/functions/_shared/voicePolicy";

describe("voice state machine", () => {
  it("matches the speaking table", () => {
    expect([canSpeak("normal", "host"), canSpeak("normal", "participant")]).toEqual([true, true]);
    expect([canSpeak("stage", "host"), canSpeak("stage", "participant")]).toEqual([true, false]);
    expect([canSpeak("emergency", "host"), canSpeak("emergency", "participant")]).toEqual([true, true]);
    expect([canSpeak("paused", "host"), canSpeak("paused", "participant")]).toEqual([false, false]);
  });

  it("only ends an emergency into paused", () => {
    expect(nextModes("emergency")).toEqual(["paused"]);
    expect(canTransition("emergency", "normal")).toBe(false);
    expect(canTransition("emergency", "stage")).toBe(false);
    expect(canTransition("paused", "normal")).toBe(true);
    expect(canTransition("normal", "paused")).toBe(false);
    expect(canTransition("stage", "stage")).toBe(true);
  });

  it("auto-unmutes only in an emergency", () => {
    expect(["normal", "stage", "emergency", "paused"].map((m) => autoUnmute(m as never))).toEqual([false, false, true, false]);
  });

  it("never grants data publishing and drops the camera when cameras are off", () => {
    expect(voicePermissions("normal", "participant", false)).toEqual({ canPublish: true, canSubscribe: true, canPublishData: false, sources: ["microphone", "camera"] });
    expect(voicePermissions("normal", "participant", true).sources).toEqual(["microphone"]);
    expect(voicePermissions("stage", "participant", false)).toMatchObject({ canPublish: false, sources: [] });
  });

  it("parses metadata defensively", () => {
    expect(roleOfIdentity("host-abc")).toBe("host");
    expect(roleOfIdentity("0b7c…")).toBe("participant");
    expect(parseRoomMeta('{"mode":"stage","cameras_disabled":1}')).toMatchObject({ mode: "stage", cameras_disabled: true });
    expect(parseRoomMeta('{"mode":"party"}')).toBeNull();
    expect(parseRoomMeta("nope")).toBeNull();
    expect(parseParticipantMeta('{"name":"Rood","role":"admin"}')).toMatchObject({ name: "Rood", role: "participant" });
  });
});
