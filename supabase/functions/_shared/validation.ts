// Pure validation helpers. No Deno or Node APIs, so they are unit-tested with
// Vitest (tests/unit) and used by the Edge Functions.

export const COLOURS = [
  "red", "blue", "green", "pink", "orange", "yellow", "black", "white", "purple",
  "brown", "cyan", "lime", "maroon", "rose", "banana", "gray", "tan", "coral",
] as const;
export type Colour = (typeof COLOURS)[number];

export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 20;
export const NOTE_MAX = 500;
export const AVATAR_MAX_BYTES = 512 * 1024;

/** 32 characters: no 0/O, 1/I. A power of two, so `byte & 31` is unbiased. */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 8;

const NICKNAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} _.\-']*$/u;

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** Trim, NFKC-normalise and collapse whitespace, then validate. */
export function normaliseNickname(raw: unknown): Result<string> {
  if (typeof raw !== "string") return { ok: false, error: "nickname_required" };
  const value = raw.normalize("NFKC").replace(/\s+/g, " ").trim();
  const length = Array.from(value).length;
  if (length === 0) return { ok: false, error: "nickname_required" };
  if (length < NICKNAME_MIN) return { ok: false, error: "nickname_too_short" };
  if (length > NICKNAME_MAX) return { ok: false, error: "nickname_too_long" };
  if (!NICKNAME_RE.test(value)) return { ok: false, error: "nickname_invalid_chars" };
  return { ok: true, value };
}

/** Key used for case-insensitive uniqueness. Must match the DB generated column. */
export function nameKey(nickname: string): string {
  return nickname.trim().toLowerCase();
}

export function normaliseColour(raw: unknown): Result<Colour | null> {
  if (raw === undefined || raw === null || raw === "") return { ok: true, value: null };
  if (typeof raw === "string" && (COLOURS as readonly string[]).includes(raw)) {
    return { ok: true, value: raw as Colour };
  }
  return { ok: false, error: "colour_invalid" };
}

export function normaliseNote(raw: unknown): Result<string | null> {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, error: "note_invalid" };
  const value = raw.replace(/\r\n/g, "\n").trim();
  if (value === "") return { ok: true, value: null };
  if (Array.from(value).length > NOTE_MAX) return { ok: false, error: "note_too_long" };
  return { ok: true, value };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function isUuid(raw: unknown): raw is string {
  return typeof raw === "string" && UUID_RE.test(raw);
}

export type ImageKind = "webp" | "png" | "jpg";
export const IMAGE_MIME: Record<ImageKind, string> = {
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
};

/** Identify an image by its magic bytes (never trust the declared type). */
export function sniffImage(bytes: Uint8Array): ImageKind | null {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (
    b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) return "png";
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && // RIFF
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 // WEBP
  ) return "webp";
  return null;
}

/** Uppercase, strip separators/spaces. Returns null if it cannot be a valid code. */
export function normalisePlayerCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.toUpperCase().replace(/[\s\-_.]/g, "");
  if (value.length !== CODE_LENGTH) return null;
  for (const ch of value) if (!CODE_ALPHABET.includes(ch)) return null;
  return value;
}

export function formatPlayerCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export function generatePlayerCode(randomBytes: Uint8Array): string {
  if (randomBytes.length < CODE_LENGTH) throw new Error("not enough random bytes");
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[randomBytes[i] & 31];
  return out;
}
