// Small Web Crypto helpers (work in Deno, browsers and Node 20+).
import { generatePlayerCode } from "./validation.ts";

const enc = new TextEncoder();

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function base64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 256-bit random bearer token for a participant. */
export function newAccessToken(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export function newPlayerCode(): string {
  return generatePlayerCode(crypto.getRandomValues(new Uint8Array(8)));
}

export function tokenHash(token: string): Promise<string> {
  return sha256Hex(`token:${token}`);
}

/** Bound to the player id so equal codes never produce equal hashes. */
export function codeHash(playerId: string, code: string): Promise<string> {
  return sha256Hex(`code:${playerId}:${code}`);
}

/** Constant-time comparison of two equal-length strings. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
