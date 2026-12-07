import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { anon, createEvent, deleteEvents, local, postJson, registerHttp, service, uniq } from "./helpers";

const events: string[] = [];
let openEvent: string;

beforeAll(async () => {
  openEvent = await createEvent();
  events.push(openEvent);
});
afterAll(() => deleteEvents(events));

const who = (p: { player_id: string; access_token: string }, token = p.access_token) =>
  postJson("whoami", { player_id: p.player_id, token });

describe("register + identity", () => {
  it("registers, then the token survives a 'refresh' (whoami)", async () => {
    const name = uniq("Crew");
    const { status, body } = await registerHttp({ event_id: openEvent, nickname: name, colour: "cyan", note: "secret!" });
    expect(status).toBe(201);
    expect(body.registrations).toEqual([expect.objectContaining({ event_id: openEvent, status: "confirmed" })]);
    expect(body.player_code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    expect(body.access_token.length).toBeGreaterThanOrEqual(43);

    const me = await who(body);
    expect(me.status).toBe(200);
    expect(me.body.player.display_name).toBe(name);
    expect(me.body.player.colour).toBe("cyan");
    expect(me.body.registrations[0].event.id).toBe(openEvent);
    expect(JSON.stringify(me.body)).not.toContain("secret!");

    expect((await who(body, "forged-token")).status).toBe(401);

    // Only hashes are stored.
    const { data: priv } = await service().from("player_private").select("*").eq("player_id", body.player_id).single();
    expect(priv.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(priv.token_hash).not.toContain(body.access_token);
    expect(priv.code_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(priv.note).toBe("secret!");
    expect(priv.ip_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("signs up for several slots at once", async () => {
    const a = await createEvent();
    const b = await createEvent({ capacity_enabled: true, capacity: 1 });
    events.push(a, b);
    await registerHttp({ event_id: b, nickname: uniq("Taken") });
    const { status, body } = await registerHttp({ event_id: [a, b, a], nickname: uniq("Multi") });
    expect(status).toBe(201);
    const byEvent = Object.fromEntries(body.registrations.map((r: { event_id: string; status: string }) => [r.event_id, r.status]));
    expect(byEvent).toEqual({ [a]: "confirmed", [b]: "waiting" });
  });

  it("rejects duplicate nicknames case-insensitively, across events", async () => {
    const other = await createEvent();
    events.push(other);
    const name = uniq("Dup");
    expect((await registerHttp({ event_id: openEvent, nickname: name })).status).toBe(201);
    const dup = await registerHttp({ event_id: other, nickname: `  ${name.toUpperCase()} ` });
    expect(dup.status).toBe(409);
    expect(dup.body.error).toBe("nickname_taken");
  });

  it("validates input", async () => {
    expect((await registerHttp({ event_id: openEvent, nickname: "x" })).body.error).toBe("nickname_too_short");
    expect((await registerHttp({ event_id: openEvent, nickname: "<b>hi</b>" })).body.error).toBe("nickname_invalid_chars");
    expect((await registerHttp({ event_id: openEvent, nickname: uniq(), colour: "magenta" })).body.error).toBe("colour_invalid");
    expect((await registerHttp({ nickname: uniq() })).body.error).toBe("event_required");
    expect((await registerHttp({ event_id: "not-a-uuid", nickname: uniq() })).body.error).toBe("bad_request");
    expect((await registerHttp({ event_id: crypto.randomUUID(), nickname: uniq() })).status).toBe(404);
  });

  it("refuses closed and draft events, all or nothing", async () => {
    const closed = await createEvent({ status: "closed", registration_open: false });
    const draft = await createEvent({ status: "draft", registration_open: true });
    events.push(closed, draft);
    expect((await registerHttp({ event_id: closed, nickname: uniq() })).body.error).toBe("registration_closed");
    expect((await registerHttp({ event_id: draft, nickname: uniq() })).body.error).toBe("event_not_found");
    const name = uniq("Half");
    expect((await registerHttp({ event_id: [openEvent, closed], nickname: name })).body.error).toBe("registration_closed");
    const { count } = await service().from("players").select("*", { count: "exact", head: true }).eq("display_name", name);
    expect(count).toBe(0);
  });
});

describe("adding and leaving slots", () => {
  it("join adds a slot, leave removes it, the last one stays", async () => {
    const extra = await createEvent();
    events.push(extra);
    const p = (await registerHttp({ event_id: openEvent, nickname: uniq("Hop") })).body;
    const base = { player_id: p.player_id, token: p.access_token };

    const joined = await postJson("moments", { ...base, action: "join", event_id: extra });
    expect(joined.status).toBe(200);
    expect(joined.body.registrations.map((r: { event_id: string }) => r.event_id).sort()).toEqual([openEvent, extra].sort());
    expect((await postJson("moments", { ...base, action: "join", event_id: extra })).body.error).toBe("already_registered");

    const left = await postJson("moments", { ...base, action: "leave", event_id: extra });
    expect(left.status).toBe(200);
    expect(left.body.registrations).toHaveLength(1);
    expect((await postJson("moments", { ...base, action: "leave", event_id: openEvent })).body.error).toBe("last_registration");
  });

  it("needs a valid token", async () => {
    const p = (await registerHttp({ event_id: openEvent, nickname: uniq("Tok") })).body;
    const r = await postJson("moments", { player_id: p.player_id, token: "forged", action: "join", event_id: openEvent });
    expect(r.status).toBe(401);
  });

  it("a freed place does not let a newcomer skip the waiting list", async () => {
    const ev = await createEvent({ capacity_enabled: true, capacity: 1 });
    const other = await createEvent();
    events.push(ev, other);
    const first = (await registerHttp({ event_id: [ev, other], nickname: uniq("First") })).body;
    const waiter = (await registerHttp({ event_id: ev, nickname: uniq("Waiter") })).body;
    expect(waiter.registrations[0].status).toBe("waiting");
    await postJson("moments", { player_id: first.player_id, token: first.access_token, action: "leave", event_id: ev });
    const late = (await registerHttp({ event_id: ev, nickname: uniq("Late") })).body;
    expect(late.registrations[0]).toMatchObject({ status: "waiting", waiting_position: 2 });
  });
});

describe("avatars", () => {
  const webp = new Uint8Array(readFileSync("public/assets/crewmates/lime.webp"));

  it("stores a valid image and serves it publicly", async () => {
    const { status, body } = await registerHttp({ event_id: openEvent, nickname: uniq("Pic") }, { bytes: webp, type: "image/webp" });
    expect(status).toBe(201);
    expect(body.avatar_path).toBe(`${body.player_id}.webp`);
    const res = await fetch(`${local().API_URL}/storage/v1/object/public/avatars/${body.avatar_path}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
  });

  it("rejects a fake image (wrong magic bytes), even with an image content type", async () => {
    const fake = new TextEncoder().encode("<svg onload=alert(1)></svg>".padEnd(200, " "));
    const r = await registerHttp({ event_id: openEvent, nickname: uniq() }, { bytes: fake, type: "image/webp" });
    expect(r.status).toBe(415);
    expect(r.body.error).toBe("avatar_invalid");
  });

  it("rejects images over 512 KB", async () => {
    const big = new Uint8Array(513 * 1024);
    big.set([0xff, 0xd8, 0xff, 0xe0]);
    const r = await registerHttp({ event_id: openEvent, nickname: uniq() }, { bytes: big, type: "image/jpeg" });
    expect(r.status).toBe(413);
  });

  it("the browser (anon) cannot upload to the bucket directly", async () => {
    const { error } = await anon().storage.from("avatars").upload(`${crypto.randomUUID()}.webp`, webp, { contentType: "image/webp" });
    expect(error).not.toBeNull();
  });
});

describe("capacity and waiting list", () => {
  it("fills, then puts people on the waiting list in order", async () => {
    const ev = await createEvent({ capacity_enabled: true, capacity: 1 });
    events.push(ev);
    expect((await registerHttp({ event_id: ev, nickname: uniq() })).body.registrations[0].status).toBe("confirmed");
    const w1 = (await registerHttp({ event_id: ev, nickname: uniq() })).body;
    const w2 = (await registerHttp({ event_id: ev, nickname: uniq() })).body;
    expect(w1.registrations[0]).toMatchObject({ status: "waiting", waiting_position: 1 });
    expect(w2.registrations[0]).toMatchObject({ status: "waiting", waiting_position: 2 });
    expect((await who(w2)).body.registrations[0].waiting_position).toBe(2);
  });

  it("race on the last spots: 30 parallel requests, capacity 3 -> exactly 3 confirmed, rest waiting in order", async () => {
    const ev = await createEvent({ capacity_enabled: true, capacity: 3 });
    events.push(ev);
    const results = await Promise.all(
      Array.from({ length: 30 }, (_, i) => registerHttp({ event_id: ev, nickname: uniq(`Race${i}`) })),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    const slots = results.map((r) => r.body.registrations[0]);
    expect(slots.filter((s) => s.status === "confirmed")).toHaveLength(3);
    const positions = slots.filter((s) => s.status === "waiting").map((s) => s.waiting_position).sort((a, b) => a - b);
    expect(positions).toEqual(Array.from({ length: 27 }, (_, i) => i + 1));
    const { count } = await service().from("registrations").select("*", { count: "exact", head: true })
      .eq("event_id", ev).eq("status", "confirmed");
    expect(count).toBe(3);
  });

  it("parallel multi-slot sign-ups do not deadlock", async () => {
    const a = await createEvent({ capacity_enabled: true, capacity: 2 });
    const b = await createEvent({ capacity_enabled: true, capacity: 2 });
    events.push(a, b);
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) => registerHttp({ event_id: i % 2 ? [a, b] : [b, a], nickname: uniq(`Both${i}`) })),
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    for (const ev of [a, b]) {
      const { count } = await service().from("registrations").select("*", { count: "exact", head: true })
        .eq("event_id", ev).eq("status", "confirmed");
      expect(count).toBe(2);
    }
  });
});

describe("rejoin", () => {
  it("restores access with nickname + code, rotates the token", async () => {
    const name = uniq("Back");
    const reg = (await registerHttp({ event_id: openEvent, nickname: name })).body;
    const rj = await postJson("rejoin", { nickname: name.toLowerCase(), player_code: reg.player_code.toLowerCase() });
    expect(rj.status).toBe(200);
    expect(rj.body.player_id).toBe(reg.player_id);
    expect(rj.body.access_token).not.toBe(reg.access_token);

    expect((await who(reg, rj.body.access_token)).status).toBe(200);
    // The old token (e.g. a leaked personal link) no longer works.
    expect((await who(reg)).status).toBe(401);
  });

  it("wrong code and unknown nickname give the same answer", async () => {
    const name = uniq("Nope");
    await registerHttp({ event_id: openEvent, nickname: name });
    const a = await postJson("rejoin", { nickname: name, player_code: "ABCD-EFGH" });
    const b = await postJson("rejoin", { nickname: uniq("Ghost"), player_code: "ABCD-EFGH" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body).toEqual(b.body);
  });

  it("is rate limited per nickname", async () => {
    const name = uniq("Brute");
    await registerHttp({ event_id: openEvent, nickname: name });
    const statuses: number[] = [];
    for (let i = 0; i < 10; i++) statuses.push((await postJson("rejoin", { nickname: name, player_code: "ABCD-EFGH" })).status);
    expect(statuses.slice(0, 8).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(8)).toEqual([429, 429]);
  });
});

describe("anon cannot reach private data through the API", () => {
  it("player_private, rate_limits and admin_users are not readable", async () => {
    for (const table of ["player_private", "rate_limits", "admin_users"]) {
      const { data, error } = await anon().from(table).select("*");
      expect(error, table).not.toBeNull();
      expect(data).toBeNull();
    }
  });
  it("public tables expose only public-safe columns", async () => {
    const regs = await anon().from("registrations").select("*").limit(1);
    expect(regs.error).toBeNull();
    expect(Object.keys(regs.data![0]).sort()).toEqual(["created_at", "event_id", "id", "player_id", "promoted_at", "status"]);
    const players = await anon().from("players").select("*").limit(1);
    expect(players.error).toBeNull();
    expect(Object.keys(players.data![0]).sort()).toEqual(["avatar_path", "colour", "created_at", "display_name", "id", "name_key"]);
  });
  it("writes and RPCs are refused", async () => {
    const a = anon();
    expect((await a.from("players").insert({ display_name: "Hacker" })).error).not.toBeNull();
    expect((await a.from("registrations").insert({ event_id: openEvent, player_id: crypto.randomUUID(), status: "confirmed" })).error).not.toBeNull();
    expect((await a.from("events").update({ capacity: 999 }).eq("id", openEvent).select()).data ?? []).toHaveLength(0);
    expect((await a.from("announcements").insert({ title: "spam" })).error).not.toBeNull();
    expect((await a.from("room_state").update({ mode: "stage" }).eq("event_id", openEvent)).error).not.toBeNull();
    const rpc = await a.rpc("register_player", {
      p_player_id: crypto.randomUUID(), p_display_name: "Rpc", p_colour: null, p_avatar_path: null,
      p_note: null, p_token_hash: "a".repeat(64), p_code_hash: "b".repeat(64), p_ip_hash: null, p_event_ids: [openEvent],
    });
    expect(rpc.error).not.toBeNull();
    expect((await a.rpc("join_event", { p_player_id: crypto.randomUUID(), p_event_id: openEvent })).error).not.toBeNull();
    const { data } = await service().from("events").select("capacity").eq("id", openEvent).single();
    expect(data!.capacity).toBeNull();
  });
});

describe("realtime", () => {
  it("anon subscribers get player inserts", async () => {
    const client = anon();
    // The server attaches the change stream shortly after SUBSCRIBED, so keep
    // registering (a new crewmate every 2s) until the first one is pushed.
    const sent = new Set<string>();
    let timer: ReturnType<typeof setInterval> | undefined;
    const got = new Promise<string>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("no realtime event within 20s")), 20_000);
      client.channel(uniq("test"))
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "players" }, (p) => {
          const n = (p.new as { display_name: string }).display_name;
          if (sent.has(n)) {
            clearTimeout(t);
            resolve(n);
          }
        })
        .subscribe((s) => {
          if (s !== "SUBSCRIBED") return;
          const send = () => {
            const n = uniq("Live");
            sent.add(n);
            void registerHttp({ event_id: openEvent, nickname: n });
          };
          send();
          timer = setInterval(send, 2000);
        });
    });
    await expect(got).resolves.toMatch(/^Live/);
    clearInterval(timer);
    await client.removeAllChannels();
  });
});
