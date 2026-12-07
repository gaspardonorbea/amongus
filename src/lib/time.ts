// All times are stored as timestamptz (UTC) and always shown in Brussels time.
export const EVENT_TZ = "Europe/Brussels";
const LOCALE = "nl-BE";

const dayFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: EVENT_TZ, weekday: "long", day: "numeric", month: "long",
});
const shortDayFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: EVENT_TZ, weekday: "short", day: "numeric", month: "short",
});
const timeFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: EVENT_TZ, hour: "2-digit", minute: "2-digit", hour12: false,
});
const tzFmt = new Intl.DateTimeFormat(LOCALE, { timeZone: EVENT_TZ, timeZoneName: "short" });
const dateTimeFmt = new Intl.DateTimeFormat(LOCALE, {
  timeZone: EVENT_TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false,
});

export const formatDay = (iso: string) => dayFmt.format(new Date(iso));
export const formatShortDay = (iso: string) => shortDayFmt.format(new Date(iso));
export const formatTime = (iso: string) => timeFmt.format(new Date(iso));
export const formatDateTime = (iso: string) => dateTimeFmt.format(new Date(iso));

/** "CET" or "CEST" depending on the date (DST aware). */
export function tzAbbrev(iso: string): string {
  const part = tzFmt.formatToParts(new Date(iso)).find((p) => p.type === "timeZoneName");
  return part?.value ?? "Belgische tijd";
}

export function formatRange(startIso: string, endIso: string): string {
  return `${formatTime(startIso)} – ${formatTime(endIso)} ${tzAbbrev(startIso)}`;
}

// ---- Form helpers: admins type Brussels wall-clock times. ----

const partsFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: EVENT_TZ, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function brusselsParts(d: Date) {
  const p = Object.fromEntries(partsFmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}

/** ISO instant -> { date: "YYYY-MM-DD", time: "HH:mm" } in Brussels time. */
export function toBrusselsInput(iso: string): { date: string; time: string } {
  const p = brusselsParts(new Date(iso));
  const pad = (n: number) => String(n).padStart(2, "0");
  return { date: `${p.y}-${pad(p.mo)}-${pad(p.d)}`, time: `${pad(p.h)}:${pad(p.mi)}` };
}

/** Brussels wall-clock date + time -> ISO instant (UTC). DST aware. */
export function fromBrusselsInput(date: string, time: string): string {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi);
  // Offset = wall clock in Brussels minus UTC, evaluated near the target time.
  let guess = wall;
  for (let i = 0; i < 2; i++) {
    const p = brusselsParts(new Date(guess));
    const offset = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - guess;
    guess = wall - offset;
  }
  return new Date(guess).toISOString();
}
