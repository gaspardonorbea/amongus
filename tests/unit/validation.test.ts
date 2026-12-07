import { describe, expect, it } from "vitest";
import {
  CODE_ALPHABET, formatPlayerCode, generatePlayerCode, nameKey, normaliseColour, normaliseNickname,
  normaliseNote, normalisePlayerCode, sniffImage,
} from "../../supabase/functions/_shared/validation";
import { codeHash, newAccessToken, newPlayerCode, safeEqual, tokenHash } from "../../supabase/functions/_shared/crypto";
import { COLOURS } from "../../src/lib/colours";
import palette from "../../public/assets/crewmates/palette.json";

describe("nickname", () => {
  it("trims, collapses whitespace and NFKC-normalises", () => {
    expect(normaliseNickname("  Red   Leader ")).toEqual({ ok: true, value: "Red Leader" });
    expect(normaliseNickname("Ｆｕｌｌ")).toEqual({ ok: true, value: "Full" });
  });
  it("accepts accents and digits", () => {
    expect(normaliseNickname("Zoë_99").ok).toBe(true);
  });
  it("rejects bad input", () => {
    expect(normaliseNickname("")).toEqual({ ok: false, error: "nickname_required" });
    expect(normaliseNickname("a")).toEqual({ ok: false, error: "nickname_too_short" });
    expect(normaliseNickname("x".repeat(21))).toEqual({ ok: false, error: "nickname_too_long" });
    expect(normaliseNickname("<script>")).toEqual({ ok: false, error: "nickname_invalid_chars" });
    expect(normaliseNickname("_lead").ok).toBe(false);
    expect(normaliseNickname(42).ok).toBe(false);
  });
  it("name key matches the database generated column", () => {
    expect(nameKey("Red Leader")).toBe("red leader");
  });
});

describe("colour and note", () => {
  it("validates colours", () => {
    expect(normaliseColour("lime")).toEqual({ ok: true, value: "lime" });
    expect(normaliseColour("")).toEqual({ ok: true, value: null });
    expect(normaliseColour("magenta").ok).toBe(false);
  });
  it("frontend colours match the server list and the generated assets", () => {
    expect(COLOURS.map((c) => c.id)).toEqual(Object.keys(palette));
    for (const c of COLOURS) expect([c.body, c.shadow]).toEqual((palette as Record<string, string[]>)[c.id]);
  });
  it("limits notes", () => {
    expect(normaliseNote("  ")).toEqual({ ok: true, value: null });
    expect(normaliseNote("x".repeat(501)).ok).toBe(false);
  });
});

describe("image sniffing", () => {
  const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(16).fill(0)]);
  it("detects real magic bytes", () => {
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("jpg");
    expect(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("png");
    expect(sniffImage(bytes(0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50))).toBe("webp");
  });
  it("rejects anything else", () => {
    expect(sniffImage(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    expect(sniffImage(bytes(0x47, 0x49, 0x46, 0x38))).toBeNull(); // GIF
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
});

describe("player code and tokens", () => {
  it("uses no ambiguous characters", () => {
    for (const ch of "0O1I") expect(CODE_ALPHABET).not.toContain(ch);
    expect(CODE_ALPHABET).toHaveLength(32);
  });
  it("generates and formats codes", () => {
    const code = newPlayerCode();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(formatPlayerCode("ABCDEFGH")).toBe("ABCD-EFGH");
    expect(generatePlayerCode(new Uint8Array([0, 31, 32, 255, 1, 2, 3, 4]))).toBe("A9A9BCDE");
  });
  it("normalises typed codes", () => {
    expect(normalisePlayerCode("abcd-ef23")).toBe("ABCDEF23");
    expect(normalisePlayerCode("ABCD EF23")).toBe("ABCDEF23");
    expect(normalisePlayerCode("ABCD-EF20")).toBeNull(); // 0 is not in the alphabet
    expect(normalisePlayerCode("ABC")).toBeNull();
  });
  it("tokens are long and unique, hashes are hex and bound to the registration", async () => {
    const a = newAccessToken();
    expect(a.length).toBeGreaterThanOrEqual(43);
    expect(a).not.toBe(newAccessToken());
    expect(await tokenHash(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(await codeHash("id-1", "ABCDEFGH")).not.toBe(await codeHash("id-2", "ABCDEFGH"));
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});
