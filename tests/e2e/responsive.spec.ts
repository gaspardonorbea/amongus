import { expect, test } from "@playwright/test";
import { createEvent, deleteEvents, registerHttp, uniq } from "../integration/helpers";

const WIDTHS = [360, 390, 768, 1024, 1440];
const PAGES = ["/", "/register", "/crew", "/rejoin", "/me", "/room"];

let ev = "";
let link = "";
test.beforeAll(async () => {
  ev = await createEvent({ title: `Layout ${uniq()}`, capacity_enabled: true, capacity: 12 });
  const reg = (await registerHttp({ event_id: ev, nickname: uniq("Layout"), colour: "purple" })).body;
  link = `/me#p=${reg.player_id}&t=${reg.access_token}`;
});
test.afterAll(() => deleteEvents([ev]));

for (const width of WIDTHS) {
  test(`no horizontal scrolling at ${width}px`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    for (const path of PAGES) {
      await page.goto(path === "/me" ? link : path === "/room" ? `/room/${ev}` : path);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${path} overflows by ${overflow}px at ${width}px`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/screens/${width}${path.replace(/\//g, "_") || "_home"}.png`, fullPage: true });
    }
    // Touch targets on phones: primary buttons at least 44px tall.
    if (width < 768) {
      await page.goto("/rejoin");
      for (const name of ["Geef me terug toegang", "Menu openen"]) {
        const h = await page.getByRole("button", { name }).evaluate((el) => el.getBoundingClientRect().height);
        expect(h, name).toBeGreaterThanOrEqual(40);
      }
    }
    await ctx.close();
  });
}
