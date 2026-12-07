import { expect, test } from "@playwright/test";
import { createEvent, deleteEvents, registerHttp, service, uniq } from "../integration/helpers";

const created: string[] = [];
test.afterAll(() => deleteEvents(created));

test("register for two slots with a cropped avatar; access persists after a refresh", async ({ page }) => {
  const ev = await createEvent({ title: `E2E ${uniq()}` });
  const ev2 = await createEvent({ title: `E2E second ${uniq()}` });
  created.push(ev, ev2);
  const name = uniq("Crew");

  await page.goto(`/register?event=${ev}`);
  await expect(page.getByRole("checkbox", { checked: true })).toHaveValue(ev);
  await page.getByRole("checkbox", { name: /E2E second/ }).check();
  await page.getByLabel("2. Je bijnaam").fill(name);
  await page.getByRole("button", { name: /^Limoen/ }).click();
  await expect(page.getByText("Gekozen: Limoen")).toBeVisible();

  // Upload and crop.
  await page.locator("#avatar-file").setInputFiles("tests/fixtures/photo.jpg");
  const cropper = page.getByTestId("avatar-cropper");
  await expect(cropper).toBeVisible();
  const frame = cropper.getByRole("application");
  await expect(cropper.getByText("Foto laden…")).toBeHidden();
  await cropper.getByLabel("Inzoomen").click();
  const box = (await frame.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 10, { steps: 5 });
  await page.mouse.up();
  await cropper.getByRole("button", { name: "Deze foto gebruiken" }).click();
  await expect(cropper).toBeHidden();
  await expect(page.getByRole("img", { name: new RegExp(`Profielfoto van ${name}`) })).toBeVisible();

  await page.getByLabel(/Notitie voor de host/).fill("I bring snacks");
  await page.getByRole("button", { name: "Inschrijven", exact: true }).click();

  await expect(page).toHaveURL(/\/me$/);
  const status = page.getByTestId("registration-status");
  await expect(status).toHaveAttribute("data-status", "confirmed");
  await expect(status).toContainText("Je bent erbij!");
  await expect(page.getByTestId(`slot-${ev}`)).toHaveAttribute("data-status", "confirmed");
  await expect(page.getByTestId(`slot-${ev2}`)).toHaveAttribute("data-status", "confirmed");
  // Right after signing up the player code is shown once, open.
  const code = await page.getByTestId("player-code").innerText();
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  const playerId = (await page.getByTestId("player-id").textContent())!;

  // Server side: avatar stored as a 512x512 image, note private.
  const { data: player } = await service().from("players").select("avatar_path,colour").eq("id", playerId).single();
  expect(player!.colour).toBe("lime");
  expect(player!.avatar_path).toMatch(new RegExp(`^${playerId}\\.(webp|jpg)$`));
  const { data: priv } = await service().from("player_private").select("note").eq("player_id", playerId).single();
  expect(priv!.note).toBe("I bring snacks");

  // Refresh: still registered, same player and code (code now tucked away).
  await page.reload();
  await expect(page.getByTestId("registration-status")).toHaveAttribute("data-status", "confirmed");
  await expect(page.getByTestId("player-id")).toHaveText(playerId);
  await expect(page.getByTestId("player-code")).toBeHidden();
  await page.getByText("Op een ander toestel verder").click();
  await expect(page.getByTestId("player-code")).toHaveText(code);

  // Sign out of one slot; the other stays.
  page.once("dialog", (d) => d.accept());
  await page.getByTestId(`slot-${ev2}`).getByRole("button", { name: "Afmelden" }).click();
  await expect(page.getByTestId(`slot-${ev2}`)).toHaveCount(0);
  await expect(page.getByTestId(`slot-${ev}`)).toBeVisible();
  // ...and add it back from the same page.
  await page.getByTestId(`add-${ev2}`).getByRole("button", { name: "Ook inschrijven" }).click();
  await expect(page.getByTestId(`slot-${ev2}`)).toHaveAttribute("data-status", "confirmed");

  // The register form now points to the personal page instead.
  await page.goto("/register");
  await expect(page.getByRole("heading", { name: "Al aan boord" })).toBeVisible();
});

test("the public crew list updates in real time", async ({ browser }) => {
  const ev = await createEvent({ title: `Realtime ${uniq()}` });
  created.push(ev);
  const viewer = await browser.newContext();
  const page = await viewer.newPage();
  await page.goto("/crew");
  await expect(page.getByText("Live bijgewerkt")).toBeVisible({ timeout: 15_000 });
  const name = uniq("Live");
  await registerHttp({ event_id: ev, nickname: name, colour: "yellow" });
  await expect(page.getByText(name)).toBeVisible({ timeout: 15_000 });
  await viewer.close();
});

test("a full slot clearly sends you to the waiting list", async ({ page }) => {
  const ev = await createEvent({ title: `Full ${uniq()}`, capacity_enabled: true, capacity: 1 });
  created.push(ev);
  await registerHttp({ event_id: ev, nickname: uniq("First") });

  await page.goto(`/register?event=${ev}`);
  await expect(page.getByText(/Volzet: je komt op de wachtlijst/)).toBeVisible();
  await page.getByLabel("2. Je bijnaam").fill(uniq("Second"));
  await page.getByRole("button", { name: "Inschrijven", exact: true }).click();
  const status = page.getByTestId("registration-status");
  await expect(status).toHaveAttribute("data-status", "waiting");
  await expect(status).toContainText("Je staat op de wachtlijst");
  await expect(page.getByTestId(`slot-${ev}`)).toContainText("Wachtlijst · plaats 1");
});

test("personal link restores access on another device and leaves the address bar", async ({ browser }) => {
  const ev = await createEvent();
  created.push(ev);
  const name = uniq("Link");
  const reg = (await registerHttp({ event_id: ev, nickname: name })).body;
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`/me#p=${reg.player_id}&t=${reg.access_token}`);
  await expect(page.getByTestId("registration-status")).toHaveAttribute("data-status", "confirmed");
  await expect(page.getByRole("heading", { name })).toBeVisible();
  expect(page.url()).not.toContain(reg.access_token);
  await ctx.close();
});

test("rejoin with nickname + player code", async ({ page }) => {
  const ev = await createEvent();
  created.push(ev);
  const name = uniq("Rejoin");
  const reg = (await registerHttp({ event_id: ev, nickname: name })).body;
  await page.goto("/rejoin");
  await page.getByLabel("Bijnaam").fill(name);
  await page.getByLabel("Spelerscode").fill(reg.player_code.toLowerCase());
  await page.getByRole("button", { name: "Geef me terug toegang" }).click();
  await expect(page.getByTestId("registration-status")).toHaveAttribute("data-status", "confirmed");
  await page.getByText("Op een ander toestel verder").click();
  await expect(page.getByTestId("player-code")).toHaveText(reg.player_code);
});

test("a forged token is rejected", async ({ page }) => {
  const ev = await createEvent();
  created.push(ev);
  const reg = (await registerHttp({ event_id: ev, nickname: uniq("Forge") })).body;
  await page.goto(`/me#p=${reg.player_id}&t=forged-token`);
  await expect(page.getByRole("heading", { name: "Dit toestel heeft geen toegang meer" })).toBeVisible();
});
