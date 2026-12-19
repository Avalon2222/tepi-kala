import { askAgent } from "@/lib/agent";
import { LIMIT_PER_WINDOW, originAllowed, rateLimit } from "@/lib/guard";
import { quickReply } from "@/lib/quick";
import { localNow } from "@/lib/time";
import type { ChatReply, ChatTurn, Lang } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_HISTORY = 14;
const MAX_USER_LENGTH = 600;
const MAX_ASSISTANT_LENGTH = 1600;

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

/**
 * The cafe assistant. With GROQ_API_KEY set, a language model answers and calls the
 * cafe tools; without it, or when the model is unavailable, the quick-answer mode
 * replies. Nothing is stored: the conversation lives in the visitor's browser.
 */
export async function POST(request: Request) {
  if (!originAllowed(request.headers)) return json(403, { error: "forbidden" });

  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0]!.trim() || "anon";
  const quota = rateLimit(ip);
  const quotaHeaders = {
    "RateLimit-Limit": String(LIMIT_PER_WINDOW),
    "RateLimit-Remaining": String(quota.remaining),
    "RateLimit-Reset": String(quota.resetSeconds),
  };
  if (quota.blocked) return json(429, { error: "rate_limit" }, { ...quotaHeaders, "Retry-After": String(quota.resetSeconds) });

  let payload: { messages?: unknown; lang?: unknown };
  try {
    const raw = await request.text();
    if (raw.length > 40_000) throw new Error("too large");
    payload = JSON.parse(raw || "{}");
  } catch {
    return json(400, { error: "bad_request" }, quotaHeaders);
  }

  const uiLang: Lang = payload.lang === "en" ? "en" : "id";
  const history: ChatTurn[] = (Array.isArray(payload.messages) ? payload.messages : [])
    .filter(
      (message): message is ChatTurn =>
        Boolean(message) && (message.role === "user" || message.role === "assistant") && typeof message.content === "string",
    )
    .slice(-MAX_HISTORY)
    .map((message) =>
      message.role === "user"
        ? // Guests cannot write the assistant's internal records.
          { role: message.role, content: message.content.replace(/\[catatan sistem/gi, "[").slice(0, MAX_USER_LENGTH) }
        : { role: message.role, content: message.content.slice(0, MAX_ASSISTANT_LENGTH) },
    );

  const last = history[history.length - 1];
  if (!last || last.role !== "user" || !last.content.trim()) return json(400, { error: "bad_request" }, quotaHeaders);

  const now = localNow();
  const quick = () => json(200, { ...quickReply(history, uiLang, now), mode: "quick" } satisfies ChatReply, quotaHeaders);

  const key = process.env.GROQ_API_KEY || process.env.CHAT_API_KEY;
  if (!key) return quick();

  const started = Date.now();
  const result = await askAgent(key, history, uiLang, now);
  // Only how the answer was produced is logged, never what was said.
  console.info("[chat]", JSON.stringify({ mode: result.reply ? "ai" : "quick", model: result.model || null, attempts: result.attempts, steps: result.steps, ms: Date.now() - started }));

  if (!result.reply) return quick();
  const body: ChatReply = { reply: result.reply, cards: result.cards, steps: result.steps, ...(result.memo ? { memo: result.memo } : {}), mode: "ai" };
  return json(200, body, quotaHeaders);
}
