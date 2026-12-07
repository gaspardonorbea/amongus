// Participant identity without accounts. The player id and access token live
// in localStorage so access survives a refresh. The token is a bearer
// credential: it is only ever sent to our Edge Functions.
import { useSyncExternalStore } from "react";

const KEY = "auhub.identity.v2";

export interface Identity {
  player_id: string;
  access_token: string;
  /** Only known on the device that registered or rejoined. */
  player_code?: string;
  display_name?: string;
}

const listeners = new Set<() => void>();
let cache: Identity | null | undefined;

function read(): Identity | null {
  if (cache !== undefined) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as Identity) : null;
    cache = v && typeof v.player_id === "string" && typeof v.access_token === "string" ? v : null;
  } catch {
    cache = null;
  }
  return cache;
}

function emit() {
  listeners.forEach((l) => l());
}

export function getIdentity(): Identity | null {
  return read();
}

export function saveIdentity(id: Identity) {
  const prev = read();
  // Keep a known player code when re-saving the same player.
  const merged: Identity =
    prev && prev.player_id === id.player_id ? { ...prev, ...id, player_code: id.player_code ?? prev.player_code } : id;
  localStorage.setItem(KEY, JSON.stringify(merged));
  cache = merged;
  emit();
}

export function clearIdentity() {
  localStorage.removeItem(KEY);
  cache = null;
  emit();
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) {
      cache = undefined;
      emit();
    }
  });
}

export function useIdentity(): Identity | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => null,
  );
}

/** Personal link: the token travels in the fragment, which browsers never send to a server. */
export function personalLink(id: Identity): string {
  const params = new URLSearchParams({ p: id.player_id, t: id.access_token });
  return `${window.location.origin}${import.meta.env.BASE_URL}me#${params.toString()}`;
}

/** Reads and strips `#p=...&t=...` from the current URL. */
export function consumeLinkFragment(): Identity | null {
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash) return null;
  const params = new URLSearchParams(hash);
  const p = params.get("p");
  const t = params.get("t");
  history.replaceState(null, "", window.location.pathname + window.location.search);
  if (!p || !t) return null;
  return { player_id: p, access_token: t };
}
