import { describe, expect, it } from "vitest";
import { clampCrop, drawRect } from "../../src/lib/crop";
import { summariseEvent } from "../../src/lib/eventStatus";
import { formatRange, fromBrusselsInput, toBrusselsInput, tzAbbrev } from "../../src/lib/time";
import type { EventRow } from "../../src/lib/types";

describe("crop geometry", () => {
  it("covers the frame at zoom 1 and centres the image", () => {
    const r = drawRect({ zoom: 1, x: 0, y: 0 }, 2000, 1000, 288, 512);
    expect(r.dh).toBeCloseTo(512);
    expect(r.dw).toBeCloseTo(1024);
    expect(r.dx).toBeCloseTo(-256);
    expect(r.dy).toBeCloseTo(0);
  });
  it("never lets the image uncover the frame", () => {
    const c = clampCrop({ zoom: 1, x: 999, y: 999 }, 2000, 1000, 288);
    expect(c.x).toBeCloseTo(144);
    expect(c.y).toBe(0);
    expect(clampCrop({ zoom: 99, x: 0, y: 0 }, 100, 100, 288).zoom).toBe(4);
    expect(clampCrop({ zoom: 0.1, x: 0, y: 0 }, 100, 100, 288).zoom).toBe(1);
  });
});

const ev = (over: Partial<EventRow>): EventRow => ({
  id: "e", title: "t", starts_at: "2026-12-18T19:00:00Z", ends_at: "2026-12-18T22:00:00Z",
  status: "open", registration_open: true, capacity_enabled: false, capacity: null, created_at: "", ...over,
});

describe("event status", () => {
  it("open / waitlist / full / closed / live / finished", () => {
    expect(summariseEvent(ev({}), 5, 0).phase).toBe("open");
    const full = summariseEvent(ev({ capacity_enabled: true, capacity: 5 }), 5, 2);
    expect(full).toMatchObject({ phase: "waitlist", placesLeft: 0, joinsWaitlist: true, canRegister: true });
    expect(summariseEvent(ev({ capacity_enabled: true, capacity: 5, registration_open: false }), 5, 0).phase).toBe("full");
    expect(summariseEvent(ev({ registration_open: false }), 1, 0)).toMatchObject({ phase: "closed", canRegister: false });
    expect(summariseEvent(ev({ status: "live" }), 1, 0)).toMatchObject({ phase: "live", canRegister: true });
    expect(summariseEvent(ev({ status: "finished" }), 1, 0)).toMatchObject({ phase: "finished", canRegister: false });
  });
  it("newcomers queue behind people already waiting, even with a free place", () => {
    expect(summariseEvent(ev({ capacity_enabled: true, capacity: 5 }), 4, 1)).toMatchObject({ phase: "waitlist", placesLeft: 1, joinsWaitlist: true });
    expect(summariseEvent(ev({}), 4, 0).joinsWaitlist).toBe(false);
  });
  it("places left are hidden when capacity is disabled", () => {
    expect(summariseEvent(ev({ capacity: 10 }), 3, 0).placesLeft).toBeNull();
  });
});

describe("Brussels time", () => {
  it("shows winter times in CET", () => {
    expect(formatRange("2026-12-18T19:00:00Z", "2026-12-18T22:00:00Z")).toBe("20:00 – 23:00 CET");
  });
  it("shows summer times in CEST", () => {
    expect(tzAbbrev("2026-07-01T12:00:00Z")).toBe("CEST");
    expect(formatRange("2026-07-01T18:00:00Z", "2026-07-01T21:00:00Z")).toBe("20:00 – 23:00 CEST");
  });
});

describe("Brussels form input", () => {
  it("converts winter and summer wall-clock times to UTC", () => {
    expect(fromBrusselsInput("2026-12-18", "20:00")).toBe("2026-12-18T19:00:00.000Z");
    expect(fromBrusselsInput("2026-07-01", "20:00")).toBe("2026-07-01T18:00:00.000Z");
  });
  it("round-trips", () => {
    expect(toBrusselsInput("2026-12-18T19:00:00Z")).toEqual({ date: "2026-12-18", time: "20:00" });
    expect(toBrusselsInput(fromBrusselsInput("2026-03-29", "03:30"))).toEqual({ date: "2026-03-29", time: "03:30" });
  });
});

describe("CSV export", () => {
  it("quotes separators and quotes, and neutralises formulas", async () => {
    const { csvCell, toCsv } = await import("../../src/lib/csv");
    expect(csvCell('Sus "Detective"')).toBe('"Sus ""Detective"""');
    expect(csvCell("a;b")).toBe('"a;b"');
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("-5")).toBe("'-5");
    expect(csvCell(null)).toBe("");
    expect(toCsv([["a", 1], ["b", 2]])).toBe("﻿a;1\r\nb;2\r\n");
  });
});
