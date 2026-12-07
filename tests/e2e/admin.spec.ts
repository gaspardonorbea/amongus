import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createStaff, deleteEvents, deleteStaff, registerHttp, service, uniq } from "../integration/helpers";

const events: string[] = [];
const staff: string[] = [];
test.afterAll(async () => {
  await deleteEvents(events);
  await deleteStaff(staff);
});

async function login(page: import("@playwright/test").Page, role: "admin" | "host") {
  const s = await createStaff(role);
  staff.push(s.userId);
  await page.goto("/admin");
  await page.getByLabel("E-mailadres").fill(s.email);
  await page.getByLabel("Wachtwoord").fill(s.password);
  await page.getByRole("button", { name: "Inloggen" }).click();
  await expect(page.getByRole("link", { name: "Overzicht" })).toBeVisible();
  return s;
}

test("wrong password is refused", async ({ page }) => {
  const s = await createStaff("admin");
  staff.push(s.userId);
  await page.goto("/admin");
  await page.getByLabel("E-mailadres").fill(s.email);
  await page.getByLabel("Wachtwoord").fill("wrong-password");
  await page.getByRole("button", { name: "Inloggen" }).click();
  await expect(page.getByRole("alert")).toContainText("klopt niet");
});

test("admin runs an event: create, open, promote, export", async ({ page }) => {
  await login(page, "admin");
  const title = uniq("Slot ");

  // Create a slot (draft), then open it.
  await page.getByRole("link", { name: "Momenten" }).click();
  await page.getByRole("button", { name: "Nieuw moment" }).click();
  const form = page.getByRole("form", { name: "Nieuw moment" });
  await form.getByLabel("Naam").fill(title);
  await form.getByLabel("Datum").fill("2026-12-20");
  await form.getByLabel("Beginuur").fill("20:00");
  await form.getByLabel("Einduur").fill("01:00");
  await form.getByLabel("Status").selectOption("open");
  await form.getByLabel("Inschrijvingen open").check();
  await form.getByLabel("Maximum", { exact: true }).check();
  await form.getByLabel("Maximum aantal plaatsen").fill("1");
  await form.getByRole("button", { name: "Opslaan" }).click();
  await expect(page.getByText(title)).toBeVisible();

  const { data: ev } = await service().from("events").select("*").eq("title", title).single();
  events.push(ev!.id);
  // Brussels 20:00 in winter is 19:00 UTC; the end runs past midnight.
  expect(new Date(ev!.starts_at).toISOString()).toBe("2026-12-20T19:00:00.000Z");
  expect(new Date(ev!.ends_at).toISOString()).toBe("2026-12-21T00:00:00.000Z");
  expect(ev).toMatchObject({ status: "open", registration_open: true, capacity_enabled: true, capacity: 1 });

  // Two players: one gets the place, one waits.
  const first = uniq("First");
  const second = uniq("Second");
  await registerHttp({ event_id: ev!.id, nickname: first, note: "brengt chips" });
  const w = (await registerHttp({ event_id: ev!.id, nickname: second })).body;
  const waitingReg = w.registrations[0].registration_id;

  await page.goto(`/admin/deelnemers?moment=${ev!.id}`);
  const section = page.getByTestId(`moment-${ev!.id}`);
  await expect(section.getByText(first)).toBeVisible();
  await expect(section.getByText("brengt chips")).toBeVisible();
  const row = page.getByTestId(`row-${waitingReg}`);
  await expect(row).toHaveAttribute("data-status", "waiting");

  // Promotion is refused while full...
  await row.getByRole("button", { name: "Doorschuiven" }).click();
  await expect(page.getByRole("status")).toContainText("volzet");
  // ...so raise the capacity, then promote.
  await page.getByRole("link", { name: "Momenten" }).click();
  await page.getByTestId(`event-${ev!.id}`).getByRole("button", { name: "Aanpassen" }).click();
  await page.getByLabel("Maximum aantal plaatsen").fill("2");
  await page.getByRole("button", { name: "Opslaan" }).click();
  await expect(page.getByTestId(`event-${ev!.id}`)).toContainText("max 2 plaatsen");
  await page.getByRole("link", { name: "Deelnemers" }).click();
  await page.getByLabel("Moment", { exact: true }).selectOption(ev!.id);
  await page.getByTestId(`row-${waitingReg}`).getByRole("button", { name: "Doorschuiven" }).click();
  await expect(page.getByTestId(`row-${waitingReg}`)).toHaveAttribute("data-status", "confirmed");

  // Search and CSV export.
  await page.getByLabel("Zoek op bijnaam").fill(second);
  await expect(section.getByText(first)).toHaveCount(0);
  await page.getByLabel("Zoek op bijnaam").fill("");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "CSV" }).click()]);
  const csv = readFileSync((await download.path())!, "utf8");
  expect(csv).toContain(first);
  expect(csv).toContain("brengt chips");
  expect(csv.split("\r\n")[0]).toContain("Bijnaam");

  // Add a player by hand: a one-time code is shown.
  await page.getByRole("button", { name: "Speler toevoegen" }).click();
  const manual = uniq("Hand");
  await page.getByLabel("Bijnaam", { exact: true }).fill(manual);
  await page.getByRole("form", { name: "Speler toevoegen" }).getByLabel(title).check();
  await page.getByRole("button", { name: "Toevoegen", exact: true }).click();
  await expect(page.getByTestId("admin-player-code")).toHaveText(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  await expect(section.getByText(manual)).toBeVisible();
});

test("host sees participants and notes but no admin controls", async ({ page }) => {
  await login(page, "host");
  await page.getByRole("link", { name: "Momenten" }).click();
  await expect(page.getByText("Alleen admins kunnen momenten aanpassen.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Nieuw moment" })).toHaveCount(0);
  await page.getByRole("link", { name: "Deelnemers" }).click();
  await expect(page.getByRole("button", { name: "Speler toevoegen" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Doorschuiven" })).toHaveCount(0);
  // Hosts can post announcements, which show up on the public site in real time.
  await page.getByRole("link", { name: "Aankondigingen" }).click();
  await page.getByRole("button", { name: "Nieuwe aankondiging" }).click();
  const t = uniq("Bericht ");
  await page.getByLabel("Titel").fill(t);
  await page.getByLabel("Belangrijk").check();
  await page.getByRole("button", { name: "Publiceren" }).click();
  await expect(page.getByText(t)).toBeVisible();
  const pub = await page.context().newPage();
  await pub.goto("/");
  await expect(pub.getByText(t)).toBeVisible();
  await service().from("announcements").delete().eq("title", t);
  await expect(pub.getByText(t)).toHaveCount(0, { timeout: 15_000 });
});
