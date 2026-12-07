// HTTP helpers shared by all Edge Functions (Deno only).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.49.4";
import { sha256Hex } from "./crypto.ts";

const allowedOrigins = (Deno.env.get("ALLOWED_ORIGINS") ?? "*")
  .split(",").map((s) => s.trim()).filter(Boolean);

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allow = allowedOrigins.includes("*")
    ? "*"
    : allowedOrigins.includes(origin) ? origin : allowedOrigins[0] ?? "";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

export function json(req: Request, status: number, body: unknown, extra: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(req),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extra,
    },
  });
}

export function fail(req: Request, status: number, error: string, message: string, extra: Record<string, unknown> = {}) {
  return json(req, status, { error, message, ...extra });
}

export class ConfigError extends Error {}

export function requireEnv(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new ConfigError(`De server is niet goed ingesteld: ${name} ontbreekt`);
  return v;
}

let admin: SupabaseClient | null = null;
/** Service-role client. Bypasses RLS: only ever used server-side. */
export function adminClient(): SupabaseClient {
  admin ??= createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}

export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? req.headers.get("cf-connecting-ip") ?? "unknown";
}

/** Salted hash of the caller IP. Raw IPs are never stored. */
export async function ipHash(req: Request): Promise<string> {
  // Falls back to the service role key (server-only secret) when no salt is set.
  const salt = Deno.env.get("IP_HASH_SALT") || requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  return sha256Hex(`ip:${salt}:${clientIp(req)}`);
}

export function envInt(name: string, fallback: number): number {
  const n = Number.parseInt(Deno.env.get(name) ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** Returns true when allowed. Fails closed if the limiter itself errors. */
export async function rateLimit(bucket: string, limit: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await adminClient().rpc("hit_rate_limit", {
    p_bucket: bucket,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error("rate limit error", error);
    return false;
  }
  return data === true;
}

export function tooMany(req: Request, windowSeconds: number) {
  return json(req, 429, {
    error: "rate_limited",
    message: "Te veel pogingen. Wacht een paar minuten en probeer opnieuw.",
  }, { "Retry-After": String(windowSeconds) });
}

export async function readJson(req: Request, maxBytes = 8 * 1024): Promise<Record<string, unknown> | null> {
  const text = await req.text();
  if (text.length > maxBytes) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/** Wraps a handler with CORS preflight and uniform error handling. */
export function serve(handler: (req: Request) => Promise<Response>) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
    try {
      return await handler(req);
    } catch (e) {
      if (e instanceof ConfigError) {
        console.error(e.message);
        return fail(req, 500, "server_misconfigured", e.message);
      }
      console.error("unhandled", e);
      return fail(req, 500, "server_error", "Er liep iets mis bij ons. Probeer het opnieuw.");
    }
  });
}
