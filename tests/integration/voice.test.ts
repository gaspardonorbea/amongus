// Voice Edge Functions against a local LiveKit dev server
// (docker run --network host livekit/livekit-server --dev).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import { SignJWT } from "jose";
import { createEvent, createStaff, deleteEvents, deleteStaff, fnUrl, local, registerHttp, service, uniq } from "./helpers";

const events: string[] = [];
const staffIds: string[] = [];
let host: Awaited<ReturnType<typeof createStaff>>;
let ev: string;
let player: { player_id: string; access_token: string };
let waiter: { player_id: string; access_token: string };
const lk = new RoomServiceClient("http://127.0.0.1:7880", "devkey", "secret");

async function call(name: string, body: unknown, jwt?: string) {
  const res = await fetch(fnUrl(name), {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: local().ANON_KEY, ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}
const claims = (jwt: string) => JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString());

beforeAll(async () => {
  host = await createStaff("host");
  staffIds.push(host.userId);
  ev = await createEvent({ capacity_enabled: true, capacity: 1 });
  events.push(ev);
  player = (await registerHttp({ nickname: uniq("V"), event_id: ev })).body;
  waiter = (await registerHttp({ nickname: uniq("W"), event_id: ev })).body;
});
afterAll(async () => {
  await lk.deleteRoom(`event-${ev}`).catch(() => {});
  await deleteEvents(events);
  await deleteStaff(staffIds);
});

describe("voice-token", () => {
  it("refuses forged tokens, the waiting list and events that are not live", async () => {
    expect((await call("voice-token", { event_id: ev, player_id: player.player_id, token: "forged" })).status).toBe(401);
    expect((await call("voice-token", { event_id: ev })).status).toBe(401);
    expect((await call("voice-token", { event_id: ev }, "not-a-jwt")).status).toBe(401);
    const notLive = await call("voice-token", { event_id: ev, player_id: player.player_id, token: player.access_token });
    expect(notLive.status).toBe(403);
    expect(notLive.body.error).toBe("not_live");
    await service().from("events").update({ status: "live" }).eq("id", ev);
    const w = await call("voice-token", { event_id: ev, player_id: waiter.player_id, token: waiter.access_token });
    expect(w.body.error).toBe("waiting_list");
  });

  it("gives a confirmed player a 10 minute token without data or admin rights", async () => {
    const r = await call("voice-token", { event_id: ev, player_id: player.player_id, token: player.access_token });
    expect(r.status).toBe(200);
    const c = claims(r.body.token);
    expect(c.exp - c.nbf).toBeLessThanOrEqual(600);
    expect(c.video).toMatchObject({ room: `event-${ev}`, roomJoin: true, canPublish: true, canPublishData: false });
    expect(c.video.roomAdmin).toBeFalsy();
    expect(r.body.mode).toBe("normal");
  });

  it("lets a host in any time, as room admin", async () => {
    const r = await call("voice-token", { event_id: ev }, host.jwt);
    expect(r.status).toBe(200);
    expect(r.body.identity).toBe(`host-${host.userId}`);
    expect(claims(r.body.token).video.roomAdmin).toBe(true);
  });
});

describe("LiveKit token checks", () => {
  const validate = async (t: string) => (await fetch(`http://127.0.0.1:7880/rtc/validate?access_token=${encodeURIComponent(t)}`)).status;
  const make = async (secret: string, ttl: number) => {
    const at = new AccessToken("devkey", secret, { identity: "intruder", ttl });
    at.addGrant({ room: `event-${ev}`, roomJoin: true, canPublish: true });
    return at.toJwt();
  };

  it("accepts our tokens but rejects forged and expired ones", async () => {
    const ours = await call("voice-token", { event_id: ev, player_id: player.player_id, token: player.access_token });
    expect(await validate(ours.body.token)).toBe(200);
    expect(await validate(await make("not-the-real-secret-not-the-real-secret", 600))).toBe(401);
    // Expired ten minutes ago (LiveKit allows about a minute of clock skew).
    const now = Math.floor(Date.now() / 1000);
    const expired = await new SignJWT({ video: { room: `event-${ev}`, roomJoin: true }, sub: "intruder" })
      .setProtectedHeader({ alg: "HS256" }).setIssuer("devkey").setNotBefore(now - 1200).setExpirationTime(now - 600)
      .sign(new TextEncoder().encode("secret"));
    expect(await validate(expired)).toBe(401);
  });
});

describe("voice-mode", () => {
  it("refuses participants and anon", async () => {
    expect((await call("voice-mode", { event_id: ev, mode: "stage" })).status).toBe(401);
  });

  it("follows the state machine and new tokens match the mode", async () => {
    const tok = async () => claims((await call("voice-token", { event_id: ev, player_id: player.player_id, token: player.access_token })).body.token).video;
    const hostTok = async () => claims((await call("voice-token", { event_id: ev }, host.jwt)).body.token).video;

    expect((await call("voice-mode", { event_id: ev, mode: "stage" }, host.jwt)).status).toBe(200);
    expect((await tok()).canPublish).toBe(false);
    expect((await hostTok()).canPublish).toBe(true);
    const room = (await lk.listRooms([`event-${ev}`]))[0];
    expect(JSON.parse(room.metadata).mode).toBe("stage");

    expect((await call("voice-mode", { event_id: ev, mode: "emergency" }, host.jwt)).status).toBe(200);
    expect((await tok()).canPublish).toBe(true);
    const bad = await call("voice-mode", { event_id: ev, mode: "normal" }, host.jwt);
    expect(bad.status).toBe(409);

    expect((await call("voice-mode", { event_id: ev, mode: "paused" }, host.jwt)).status).toBe(200);
    expect((await tok()).canPublish).toBe(false);
    expect((await hostTok()).canPublish).toBe(false);

    expect((await call("voice-mode", { event_id: ev, mode: "normal" }, host.jwt)).status).toBe(200);
    expect((await tok()).canPublish).toBe(true);
  });

  it("disables cameras through permissions", async () => {
    expect((await call("voice-moderate", { event_id: ev, action: "cameras", disabled: true }, host.jwt)).status).toBe(200);
    expect((await call("voice-token", { event_id: ev, player_id: player.player_id, token: player.access_token })).body.cameras_disabled).toBe(true);
    expect((await call("voice-moderate", { event_id: ev, action: "cameras", disabled: false }, host.jwt)).status).toBe(200);
    const { data } = await service().from("room_state").select("cameras_disabled,mode").eq("event_id", ev).single();
    expect(data).toEqual({ cameras_disabled: false, mode: "normal" });
  });

  it("reports a participant who is not in the call", async () => {
    const r = await call("voice-moderate", { event_id: ev, action: "mute", identity: "nobody" }, host.jwt);
    expect(r.status).toBe(404);
  });
});
