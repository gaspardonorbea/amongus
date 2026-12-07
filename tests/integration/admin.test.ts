import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminFn, anon, createEvent, createStaff, deleteEvents, deleteStaff, postJson, registerHttp, service, uniq } from "./helpers";

const events: string[] = [];
const staffIds: string[] = [];
let admin: Awaited<ReturnType<typeof createStaff>>;
let host: Awaited<ReturnType<typeof createStaff>>;
let ev: string;

beforeAll(async () => {
  admin = await createStaff("admin");
  host = await createStaff("host");
  staffIds.push(admin.userId, host.userId);
  ev = await createEvent({ capacity_enabled: true, capacity: 1 });
  events.push(ev);
});
afterAll(async () => {
  await deleteEvents(events);
  await deleteStaff(staffIds);
});

describe("admin Edge Function", () => {
  it("refuses anon, a plain user token and hosts", async () => {
    expect((await adminFn(null, { action: "add_player" })).status).toBe(401);
    expect((await adminFn("not-a-jwt", { action: "add_player" })).status).toBe(401);
    const r = await adminFn(host.jwt, { action: "add_player", nickname: uniq(), event_ids: [ev] });
    expect(r.status).toBe(403);
  });

  it("adds a player whose one-time code works for rejoin", async () => {
    const name = uniq("Manual");
    const r = await adminFn(admin.jwt, { action: "add_player", nickname: name, colour: "pink", note: "via host", event_ids: [ev] });
    expect(r.status).toBe(201);
    expect(r.body.player_code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    const rj = await postJson("rejoin", { nickname: name, player_code: r.body.player_code });
    expect(rj.status).toBe(200);
    expect(rj.body.player_id).toBe(r.body.player_id);
  });

  it("resets a player code: the old code stops working", async () => {
    const name = uniq("Reset");
    const reg = (await registerHttp({ event_id: ev, nickname: name })).body;
    const r = await adminFn(admin.jwt, { action: "reset_code", player_id: reg.player_id });
    expect(r.status).toBe(200);
    expect((await postJson("rejoin", { nickname: name, player_code: reg.player_code })).status).toBe(401);
    expect((await postJson("rejoin", { nickname: name, player_code: r.body.player_code })).status).toBe(200);
  });

  it("removes a player completely", async () => {
    const reg = (await registerHttp({ event_id: ev, nickname: uniq("Gone") })).body;
    expect((await adminFn(admin.jwt, { action: "remove_player", player_id: reg.player_id })).status).toBe(200);
    const { count } = await service().from("registrations").select("*", { count: "exact", head: true }).eq("player_id", reg.player_id);
    expect(count).toBe(0);
    expect((await postJson("whoami", { player_id: reg.player_id, token: reg.access_token })).status).toBe(404);
  });
});

describe("staff through RLS", () => {
  it("admin promotes and moves; host may not", async () => {
    const other = await createEvent();
    events.push(other);
    const evFull = await createEvent({ capacity_enabled: true, capacity: 1 });
    events.push(evFull);
    const a = (await registerHttp({ event_id: evFull, nickname: uniq("A") })).body;
    const b = (await registerHttp({ event_id: evFull, nickname: uniq("B") })).body;
    const bReg = b.registrations[0].registration_id;
    expect(b.registrations[0].status).toBe("waiting");

    expect((await host.client.rpc("admin_promote", { p_registration_id: bReg })).error?.message).toBe("forbidden");
    expect((await admin.client.rpc("admin_promote", { p_registration_id: bReg })).error?.message).toBe("event_full");

    const move = await admin.client.rpc("admin_move", { p_registration_id: a.registrations[0].registration_id, p_to_event: other });
    expect(move.error).toBeNull();
    const promote = await admin.client.rpc("admin_promote", { p_registration_id: bReg });
    expect(promote.error).toBeNull();
    const { data } = await service().from("registrations").select("status,promoted_at").eq("id", bReg).single();
    expect(data!.status).toBe("confirmed");
    expect(data!.promoted_at).not.toBeNull();
  });

  it("host reads notes but not hashes, and cannot edit events", async () => {
    const reg = (await registerHttp({ event_id: ev, nickname: uniq("Note"), note: "allergic to sus" })).body;
    const { data } = await host.client.from("player_private").select("note").eq("player_id", reg.player_id).single();
    expect(data!.note).toBe("allergic to sus");
    expect((await host.client.from("player_private").select("token_hash")).error).not.toBeNull();
    const upd = await host.client.from("events").update({ capacity: 99 }).eq("id", ev).select();
    expect(upd.data ?? []).toHaveLength(0);
    const ins = await host.client.from("announcements").insert({ title: uniq("Host says") }).select("created_by").single();
    expect(ins.error).toBeNull();
    expect(ins.data!.created_by).toBe(host.userId);
    await service().from("announcements").delete().eq("created_by", host.userId);
  });

  it("admin manages events", async () => {
    const { data, error } = await admin.client.from("events").insert({
      title: uniq("Admin slot"), starts_at: new Date(Date.now() + 864e5).toISOString(),
      ends_at: new Date(Date.now() + 864e5 + 36e5).toISOString(), status: "draft",
    }).select("id").single();
    expect(error).toBeNull();
    events.push(data!.id);
    const { data: rs } = await service().from("room_state").select("mode").eq("event_id", data!.id).single();
    expect(rs!.mode).toBe("normal");
    expect((await admin.client.from("events").delete().eq("id", data!.id)).error).toBeNull();
  });
});
