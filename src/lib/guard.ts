import { createHash } from "node:crypto";

export const LIMIT_PER_WINDOW = 30;
const WINDOW_MS = 10 * 60 * 1000;

/**
 * Only the site itself may call the chat API: the Origin header has to match the host
 * the request arrived on. Requests without an Origin (scripts, other sites' servers) are refused.
 */
export function originAllowed(headers: Headers): boolean {
  const origin = headers.get("origin");
  if (!origin) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }
  const allowed = new Set<string>();
  for (const name of ["x-forwarded-host", "host"]) {
    const value = headers.get(name);
    if (value) allowed.add(value.split(",")[0]!.trim().toLowerCase());
  }
  for (const extra of (process.env.CHAT_ALLOWED_ORIGINS || "").split(",")) {
    if (extra.trim()) allowed.add(extra.trim().toLowerCase());
  }
  return allowed.has(originHost);
}

type Counter = { start: number; count: number };
const counters = new Map<string, Counter>();

/**
 * A small in-memory limiter. Each server instance keeps its own counters, which is
 * enough to stop one visitor from hammering the endpoint.
 */
export function rateLimit(ip: string, now = Date.now()): { blocked: boolean; remaining: number; resetSeconds: number } {
  const key = createHash("sha256").update(ip).digest("hex").slice(0, 16);
  if (counters.size > 5000) {
    for (const [name, counter] of counters) if (now - counter.start > WINDOW_MS) counters.delete(name);
  }
  let counter = counters.get(key);
  if (!counter || now - counter.start > WINDOW_MS) counter = { start: now, count: 0 };
  counter.count += 1;
  counters.set(key, counter);
  return {
    blocked: counter.count > LIMIT_PER_WINDOW,
    remaining: Math.max(0, LIMIT_PER_WINDOW - counter.count),
    resetSeconds: Math.max(1, Math.ceil((counter.start + WINDOW_MS - now) / 1000)),
  };
}
