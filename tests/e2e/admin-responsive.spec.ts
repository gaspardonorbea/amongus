import { expect, test } from "@playwright/test";
import { createEvent, createStaff, deleteEvents, deleteStaff, registerHttp, uniq } from "../integration/helpers";

test("admin pages never scroll sideways (390 and 1440 px)", async ({ browser }) => {
  const s = await createStaff("admin");
  const ev = await createEvent({ title: uniq("Layout "), capacity_enabled: true, capacity: 2 });
  for (const n of ["Sterrenstof", "Ventje", "Kapitein Koek"]) await registerHttp({ event_id: ev, nickname: uniq(n), note: "Ik ben iets later" });
  try {
    for (const [w, h] of [[390, 844], [1440, 900]]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      await page.goto("/admin");
      await page.getByLabel("E-mailadres").fill(s.email);
      await page.getByLabel("Wachtwoord").fill(s.password);
      await page.getByRole("button", { name: "Inloggen" }).click();
      await expect(page.getByRole("link", { name: "Overzicht" })).toBeVisible();
      for (const path of ["", "/momenten", "/deelnemers", "/aankondigingen"]) {
        await page.goto(`/admin${path}`);
        await expect(page.getByRole("heading").first()).toBeVisible();
        await page.waitForLoadState("networkidle");
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `/admin${path} at ${w}px`).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `test-results/screens/admin-${w}${path.replace("/", "-") || "-home"}.png`, fullPage: true });
      }
      await ctx.close();
    }
  } finally {
    await deleteEvents([ev]);
    await deleteStaff([s.userId]);
  }
});
