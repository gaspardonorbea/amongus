// Real group voice with several Chromium contexts and fake microphones, against
// a local LiveKit dev server. Checks the four states and tries to break them.
import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";
import { RoomServiceClient, TrackType } from "livekit-server-sdk";
import { createEvent, createStaff, deleteEvents, deleteStaff, registerHttp, service, uniq } from "../integration/helpers";

test.use({
  launchOptions: {
    ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
  },
  permissions: ["microphone", "camera"],
});
test.setTimeout(180_000);

const lk = new RoomServiceClient("http://127.0.0.1:7880", "devkey", "secret");
let ev: string;
let host: Awaited<ReturnType<typeof createStaff>>;
const players: { id: string; token: string; name: string; regId: string }[] = [];
const contexts: BrowserContext[] = [];

test.beforeAll(async () => {
  ev = await createEvent({ status: "live" });
  host = await createStaff("host");
  for (const n of ["Rood", "Blauw"]) {
    const name = uniq(n);
    const r = (await registerHttp({ nickname: name, event_id: ev })).body;
    players.push({ id: r.player_id, token: r.access_token, name, regId: r.registrations[0].registration_id });
  }
});
test.afterAll(async () => {
  for (const c of contexts) await c.close().catch(() => {});
  await lk.deleteRoom(`event-${ev}`).catch(() => {});
  await deleteEvents([ev]);
  await deleteStaff([host.userId]);
});

/** Audio tracks each identity currently publishes, as LiveKit itself sees it. */
async function publishedAudio(): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const p of await lk.listParticipants(`event-${ev}`)) {
    out[p.identity] = p.tracks.filter((t) => t.type === TrackType.AUDIO && !t.muted).length;
  }
  return out;
}
const hostId = () => `host-${host.userId}`;

async function openPlayer(browser: Browser, i: number): Promise<Page> {
  const ctx = await browser.newContext();
  contexts.push(ctx);
  const page = await ctx.newPage();
  await page.goto(`/me#p=${players[i].id}&t=${players[i].token}`);
  await expect(page.getByTestId("registration-status")).toBeVisible();
  await page.goto(`/room/${ev}`);
  await page.getByTestId("join-room").click();
  await expect(page.getByTestId("call-status")).toHaveAttribute("data-status", "connected");
  return page;
}

async function openHost(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext();
  contexts.push(ctx);
  const page = await ctx.newPage();
  await page.goto("/admin");
  await page.getByLabel("E-mailadres").fill(host.email);
  await page.getByLabel("Wachtwoord").fill(host.password);
  await page.getByRole("button", { name: "Inloggen" }).click();
  await expect(page.getByRole("link", { name: "Overzicht" })).toBeVisible();
  await page.goto(`/room/${ev}`);
  await page.getByTestId("join-room").click();
  await expect(page.getByTestId("call-status")).toHaveAttribute("data-status", "connected");
  return page;
}

/** Tries to publish a microphone straight through the LiveKit SDK, as a cheater would. */
async function forceMic(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const room = (window as unknown as { __voiceRoom: { localParticipant: { setMicrophoneEnabled(on: boolean): Promise<unknown> } } }).__voiceRoom;
    try {
      await room.localParticipant.setMicrophoneEnabled(true);
      return "no-error";
    } catch (e) {
      return `error: ${(e as Error).message}`;
    }
  });
}

/** How many audio tracks from `identity` this page is actually receiving. */
async function hearing(page: Page, identity: string): Promise<number> {
  return page.evaluate((id) => {
    const room = (window as unknown as { __voiceRoom: { remoteParticipants: Map<string, { audioTrackPublications: Map<string, { isSubscribed: boolean; isMuted: boolean }> }> } }).__voiceRoom;
    const p = room.remoteParticipants.get(id);
    if (!p) return -1;
    return [...p.audioTrackPublications.values()].filter((t) => t.isSubscribed && !t.isMuted).length;
  }, identity);
}

test("normal, stage, emergency and paused are enforced by the server", async ({ browser }) => {
  const hostPage = await openHost(browser);
  const a = await openPlayer(browser, 0);
  const b = await openPlayer(browser, 1);
  const A = players[0].regId;
  const B = players[1].regId;
  await expect(hostPage.getByTestId(`seat-${A}`)).toHaveAttribute("data-connected", "true");
  await expect(hostPage.getByTestId(`seat-${B}`)).toHaveAttribute("data-connected", "true");

  // NORMAL: a participant can talk and others hear them.
  await expect(a.getByTestId("mode-banner")).toHaveAttribute("data-mode", "normal");
  await a.getByTestId("toggle-mic").click();
  await expect.poll(async () => (await publishedAudio())[A]).toBe(1);
  await expect.poll(() => hearing(b, A)).toBe(1);
  await expect(b.getByTestId(`person-${A}`)).toHaveAttribute("data-mic", "on");

  // Host mutes one participant (server-side).
  await hostPage.getByRole("button", { name: `${players[0].name} dempen` }).click();
  await expect.poll(async () => (await publishedAudio())[A]).toBe(0);
  await a.getByTestId("toggle-mic").click(); // A may unmute again in Normal
  await expect.poll(async () => (await publishedAudio())[A]).toBe(1);

  // STAGE: only the host speaks; A loses the mic and cannot force it back.
  await hostPage.getByTestId("mode-stage").click();
  for (const p of [a, b, hostPage]) await expect(p.getByTestId("mode-banner")).toHaveAttribute("data-mode", "stage");
  await expect.poll(async () => (await publishedAudio())[A] ?? 0).toBe(0);
  await expect(a.getByTestId("toggle-mic")).toBeDisabled();
  await forceMic(a);
  await a.waitForTimeout(1500);
  expect((await publishedAudio())[A] ?? 0).toBe(0);
  expect(await hearing(b, A)).toBeLessThanOrEqual(0);
  await hostPage.getByTestId("toggle-mic").click();
  await expect.poll(async () => (await publishedAudio())[hostId()]).toBe(1);
  await expect.poll(() => hearing(a, hostId())).toBe(1);

  // EMERGENCY: everyone gets the floor and microphones switch on by themselves.
  await hostPage.getByTestId("mode-emergency").click();
  for (const p of [a, b]) await expect(p.getByTestId("mode-banner")).toHaveAttribute("data-mode", "emergency");
  await expect.poll(async () => {
    const pub = await publishedAudio();
    return [pub[A], pub[B], pub[hostId()]];
  }, { timeout: 20_000 }).toEqual([1, 1, 1]);
  await expect.poll(() => hearing(a, B)).toBe(1);
  await expect.poll(() => hearing(b, A)).toBe(1);
  await expect(hostPage.getByTestId("mode-normal")).toHaveCount(0); // only "end" is offered

  // END EMERGENCY → PAUSED: nobody can speak, the host included.
  await hostPage.getByTestId("end-emergency").click();
  for (const p of [a, b, hostPage]) await expect(p.getByTestId("mode-banner")).toHaveAttribute("data-mode", "paused");
  await expect.poll(async () => {
    const pub = await publishedAudio();
    return [pub[A] ?? 0, pub[B] ?? 0, pub[hostId()] ?? 0];
  }).toEqual([0, 0, 0]);
  await forceMic(a);
  await forceMic(hostPage);
  await a.waitForTimeout(1500);
  const after = await publishedAudio();
  expect([after[A] ?? 0, after[hostId()] ?? 0]).toEqual([0, 0]);
  expect(await hearing(b, A)).toBeLessThanOrEqual(0);

  // A reconnect picks up the current (paused) mode.
  await a.getByTestId("leave-room").click();
  await a.getByTestId("join-room").click();
  await expect(a.getByTestId("call-status")).toHaveAttribute("data-status", "connected");
  await expect(a.getByTestId("mode-banner")).toHaveAttribute("data-mode", "paused");
  await expect(a.getByTestId("toggle-mic")).toBeDisabled();
  await forceMic(a);
  await a.waitForTimeout(1500);
  expect((await publishedAudio())[A] ?? 0).toBe(0);

  // The host picks the next mode explicitly: back to Normal.
  await hostPage.getByTestId("mode-normal").click();
  await expect(a.getByTestId("mode-banner")).toHaveAttribute("data-mode", "normal");
  await expect(a.getByTestId("toggle-mic")).toBeEnabled();

  // Cameras off is a permission: a camera cannot be published.
  await hostPage.getByTestId("toggle-cameras").click();
  await expect(b.getByRole("button", { name: "Camera aan" })).toBeDisabled();
  await b.evaluate(async () => {
    const room = (window as unknown as { __voiceRoom: { localParticipant: { setCameraEnabled(on: boolean): Promise<unknown> } } }).__voiceRoom;
    await room.localParticipant.setCameraEnabled(true).catch(() => {});
  });
  await b.waitForTimeout(1500);
  const vids = (await lk.listParticipants(`event-${ev}`)).flatMap((p) => p.tracks.filter((t) => t.type === TrackType.VIDEO));
  expect(vids).toHaveLength(0);

  // Remove from call.
  hostPage.once("dialog", (d) => void d.accept());
  await hostPage.getByRole("button", { name: `${players[1].name} uit de call halen` }).click();
  await expect(b.getByText("De host heeft je uit de call gehaald")).toBeVisible();
});

test("a forged participant token cannot enter", async ({ browser }) => {
  const ctx = await browser.newContext();
  contexts.push(ctx);
  const page = await ctx.newPage();
  await page.goto(`/me#p=${players[0].id}&t=forged-token`);
  await page.goto(`/room/${ev}`);
  await page.getByTestId("join-room").click();
  await expect(page.getByRole("alert")).toContainText("geen geldige toegang");
  await expect(page.getByTestId("call-status")).toHaveCount(0);
});

test("the waiting list and events that are not live stay outside", async ({ browser }) => {
  const ev2 = await createEvent({ capacity_enabled: true, capacity: 1 });
  try {
    const first = (await registerHttp({ nickname: uniq("Eerst"), event_id: ev2 })).body;
    const second = (await registerHttp({ nickname: uniq("Tweede"), event_id: ev2 })).body;
    const ctx = await browser.newContext();
    contexts.push(ctx);
    const page = await ctx.newPage();
    await page.goto(`/me#p=${first.player_id}&t=${first.access_token}`);
    await expect(page.getByTestId("registration-status")).toBeVisible();
    await page.goto(`/room/${ev2}`);
    await expect(page.getByTestId("room-blocker")).toContainText("live zet");
    await service().from("events").update({ status: "live" }).eq("id", ev2);
    await page.goto(`/me#p=${second.player_id}&t=${second.access_token}`);
    await expect(page.getByTestId("registration-status")).toBeVisible();
    await page.goto(`/room/${ev2}`);
    await expect(page.getByTestId("room-blocker")).toContainText("wachtlijst");
  } finally {
    await deleteEvents([ev2]);
  }
});
