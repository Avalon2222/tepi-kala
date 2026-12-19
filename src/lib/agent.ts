import { areas } from "../data/cafe.ts";
import { findItem, menu } from "../data/menu.ts";
import { detectLang } from "./parse.ts";
import { systemPrompt } from "./prompt.ts";
import { localNow } from "./time.ts";
import type { LocalNow } from "./time.ts";
import { bookTable, checkTables, placeOrder } from "./tools.ts";
import type { Card, ChatTurn, Lang, Step } from "./types.ts";

/**
 * The AI mode: a language model that can call the cafe's tools. The model decides
 * what to say; availability, tickets and totals always come from the tools.
 * Speaks the OpenAI-compatible chat API (Groq by default).
 */

const API_URL = process.env.CHAT_API_URL || "https://api.groq.com/openai/v1/chat/completions";

type ModelChoice = { id: string; extra?: Record<string, unknown> };

/** Tried in order. Quotas are counted per model, so the later ones add capacity. */
const DEFAULT_MODELS: ModelChoice[] = [
  { id: "openai/gpt-oss-120b", extra: { reasoning_effort: "low" } },
  { id: "openai/gpt-oss-20b", extra: { reasoning_effort: "low" } },
  { id: "qwen/qwen3.8-27b", extra: { reasoning_effort: "none" } },
];

const MAX_TOKENS = 500;
const MAX_ROUNDS = 3;
const DEADLINE_MS = 24_000;
const PER_CALL_MS = 12_000;

/* ---------- tool definitions ---------- */

/*
 * Kept small and loose on purpose. Every token of the definitions is sent with every
 * request, and the provider rejects a whole answer when a call does not fit a strict
 * schema. The tools validate everything themselves instead.
 */
const areaIds = areas.map((area) => area.id);

export const toolDefinitions = [
  {
    type: "function",
    function: {
      name: "check_tables",
      description: "Check whether a table is free. Returns the area with room, or the problem and nearby alternatives.",
      parameters: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD" },
          time: { type: "string", description: "HH:MM, 24-hour" },
          party: { type: "integer" },
          area: { type: "string", enum: areaIds, description: "Only if the guest asked for it" },
        },
        required: ["date", "time", "party"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_table",
      description: "Create the reservation (checks availability itself). Needs the guest's name.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          date: { type: "string", description: "YYYY-MM-DD" },
          time: { type: "string", description: "HH:MM, 24-hour" },
          party: { type: "integer" },
          area: { type: "string", enum: areaIds },
          contact: { type: "string", description: "WhatsApp number, if given" },
          note: { type: "string", description: "Special requests" },
        },
        required: ["name", "date", "time", "party"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "place_pickup_order",
      description: "Create a pickup order for today, after the guest confirmed it and gave a name.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                item: { type: "string", description: "Exact menu name" },
                qty: { type: "integer" },
                note: { type: "string", description: "e.g. iced, less sugar, oat milk" },
              },
              required: ["item", "qty"],
            },
          },
          pickup_time: { type: "string", description: "HH:MM today; leave out for as soon as possible" },
        },
        required: ["name", "items"],
      },
    },
  },
] as const;

/* ---------- running a tool ---------- */

export type ToolOutcome = { result: unknown; card?: Card; step?: Step; memo?: string };

export function runTool(name: string, args: Record<string, unknown>, now: LocalNow): ToolOutcome {
  if (name === "check_tables") {
    const check = checkTables(args, now);
    const summary = check.ok
      ? `tersedia di ${check.area}`
      : `${check.problem}${check.alternatives.length ? `; alternatif ${check.alternatives.map((option) => `${option.time} ${option.area}`).join(", ")}` : ""}`;
    return {
      result: check,
      step: "tables",
      memo: `cek meja ${check.date} ${check.time} untuk ${check.party} orang: ${summary}`,
      ...(!check.ok && check.alternatives.length ? { card: { type: "slots", party: check.party, options: check.alternatives } as Card } : {}),
    };
  }

  if (name === "book_table") {
    const booked = bookTable(args, now);
    if (booked.ok) {
      const t = booked.ticket;
      return {
        result: { ok: true, ticket: t },
        card: { type: "reservation", ticket: t },
        step: "booking",
        memo: `reservasi ${t.code} DIBUAT: ${t.name}, ${t.date} ${t.time}, ${t.party} orang, ${t.area}`,
      };
    }
    const alternatives = booked.check?.alternatives ?? [];
    return {
      result: booked,
      step: "tables",
      memo: `reservasi gagal: ${booked.problem}`,
      ...(alternatives.length ? { card: { type: "slots", party: booked.check!.party, options: alternatives } as Card } : {}),
    };
  }

  if (name === "place_pickup_order") {
    const placed = placeOrder(args, now);
    if (placed.ok) {
      const o = placed.order;
      return {
        result: { ok: true, order: o },
        card: { type: "order", order: o },
        step: "order",
        memo: `pesanan ${o.code} DIBUAT: ${o.name}, ${o.lines.map((line) => `${line.qty}x ${line.id}`).join(", ")}, total ${o.total}, ambil ${o.pickupTime}`,
      };
    }
    return { result: placed, memo: `pesanan gagal: ${placed.problem}` };
  }

  return { result: { ok: false, problem: "unknown_tool" } };
}

/* ---------- menu cards ---------- */

/** Menu items a text names, in the order they appear. Longer names win, so "Es Kopi Susu Kala" is not also read as a shorter item. */
export function namedItems(text: string): string[] {
  const lower = text.toLowerCase();
  const taken: { start: number; end: number; id: string }[] = [];
  for (const item of [...menu].sort((a, b) => b.name.length - a.name.length)) {
    const name = item.name.toLowerCase();
    for (let start = lower.indexOf(name); start >= 0; start = lower.indexOf(name, start + 1)) {
      const end = start + name.length;
      const wholeWord = !/[a-z0-9]/.test(lower[start - 1] || "") && !/[a-z0-9]/.test(lower[end] || "");
      if (wholeWord && !taken.some((span) => start < span.end && end > span.start)) taken.push({ start, end, id: item.id });
    }
  }
  return [...new Set(taken.sort((a, b) => a.start - b.start).map((span) => span.id))];
}

const MENU_NOTE = "kartu menu ditampilkan";

/** Items whose cards the guest has already seen in this conversation, read from the assistant's own records. */
export function shownItems(history: ChatTurn[]): string[] {
  const notes = history
    .filter((turn) => turn.role === "assistant")
    .flatMap((turn) => turn.content.match(new RegExp(`${MENU_NOTE}: [^|\\]]*`, "g")) ?? []);
  return namedItems(notes.join(" | "));
}

type Answer = { reply: string; cards: Card[]; steps: Step[]; memo?: string };

/**
 * The model recommends in words; the cards come from here. Every item the reply names
 * (up to four) gets its card, unless a ticket, receipt or slot choice is already on
 * screen or the guest has seen all of those cards before.
 */
export function withMenuCards(answer: Answer, alreadyShown: string[] = []): Answer {
  if (answer.cards.length) return answer;
  // Names in bold are the ones being offered; "espresso" in a description is only an ingredient.
  const bold = [...answer.reply.matchAll(/\*\*([^*]+)\*\*/g)].map((match) => match[1]).join(" | ");
  const offered = namedItems(bold);
  const ids = offered.length ? offered : namedItems(answer.reply);
  if (!ids.length || ids.length > 4 || ids.every((id) => alreadyShown.includes(id))) return answer;
  const note = `${MENU_NOTE}: ${ids.map((id) => findItem(id)!.name).join(", ")}`;
  return {
    ...answer,
    cards: [{ type: "menu", items: ids }],
    steps: answer.steps.includes("menu") ? answer.steps : [...answer.steps, "menu"],
    memo: answer.memo ? answer.memo.replace(/\]$/, ` | ${note}]`) : `[catatan sistem: ${note}]`,
  };
}

/* ---------- talking to the model ---------- */

type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
type ApiMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

export type AgentResult = {
  reply?: string;
  cards: Card[];
  steps: Step[];
  memo?: string;
  model?: string;
  attempts: { model: string; result: string }[];
};

class HttpError extends Error {
  status: number;
  code: string;
  retryAfter: number;
  constructor(status: number, code = "", retryAfter = 0) {
    super(`HTTP ${status}`);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

function modelList(): ModelChoice[] {
  const preferred = (process.env.CHAT_MODEL || "").trim();
  if (!preferred) return DEFAULT_MODELS;
  return [DEFAULT_MODELS.find((model) => model.id === preferred) || { id: preferred }, ...DEFAULT_MODELS.filter((model) => model.id !== preferred)];
}

/** Removes reasoning blocks and any internal record the model echoed by mistake. */
export function cleanReply(text: unknown): string {
  return String(text || "")
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/<think>[\s\S]*$/, "")
    .replace(/\[catatan sistem[^\]]*\]?/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** House style: Indonesian replies write times as 19.00. Models tend to copy the 19:00 the tools use. */
export function houseStyle(reply: string, uiLang: Lang): string {
  if ((detectLang(reply) ?? uiLang) !== "id") return reply;
  return reply.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, "$1.$2");
}

type ModelMessage = { content: string | null; tool_calls?: ToolCall[] };

async function call(key: string, body: Record<string, unknown>, remainingMs: number): Promise<ModelMessage> {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(Math.max(1000, Math.min(PER_CALL_MS, remainingMs))),
  });
  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as { error?: { code?: unknown; type?: unknown } } | null;
    const code = String(problem?.error?.code || problem?.error?.type || "").replace(/[^a-z0-9_]/gi, "").slice(0, 40);
    throw new HttpError(response.status, code, Number(response.headers.get("retry-after")) || 0);
  }
  const data = (await response.json()) as { choices?: { message?: ModelMessage }[] };
  const message = data.choices?.[0]?.message;
  return { content: message?.content ?? null, tool_calls: message?.tool_calls };
}

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The language to answer in: that of the guest's latest message that shows one, else the page language. */
export function replyLanguage(history: ChatTurn[], uiLang: Lang): Lang {
  for (let index = history.length - 1; index >= 0; index--) {
    const turn = history[index]!;
    const lang = turn.role === "user" ? detectLang(turn.content) : undefined;
    if (lang) return lang;
  }
  return uiLang;
}

/** A model that just answered "rate limited" is left alone until its limit resets. */
const restingUntil = new Map<string, number>();
const MAX_REST_MS = 60_000;

class Unavailable extends Error {}

export async function askAgent(key: string, history: ChatTurn[], uiLang: Lang, now: LocalNow = localNow()): Promise<AgentResult> {
  const deadline = Date.now() + DEADLINE_MS;
  const attempts: AgentResult["attempts"] = [];
  const models = modelList();
  const lang = replyLanguage(history, uiLang);
  const messages: ApiMessage[] = [{ role: "system", content: systemPrompt(now, lang) }, ...history.map((turn) => ({ role: turn.role, content: turn.content }) as ApiMessage)];
  const cards: Card[] = [];
  const steps: Step[] = [];
  const memos: string[] = [];
  let current = 0;

  /** One request, moving down the list of models when one is busy or fails. The model that answers keeps the conversation. */
  async function next(toolChoice: "auto" | "none"): Promise<ModelMessage> {
    for (; current < models.length; current++) {
      const model = models[current]!;
      const remaining = deadline - Date.now();
      if (remaining < 1500) throw new Unavailable("deadline");
      if ((restingUntil.get(model.id) ?? 0) > Date.now()) {
        attempts.push({ model: model.id, result: "resting" });
        continue;
      }
      try {
        const message = await call(
          key,
          { model: model.id, temperature: 0.3, max_completion_tokens: MAX_TOKENS, messages, tools: toolDefinitions, tool_choice: toolChoice, ...(model.extra || {}) },
          remaining,
        );
        const usable = (message.tool_calls?.length ?? 0) > 0 || cleanReply(message.content);
        if (usable) return message;
        attempts.push({ model: model.id, result: "empty" });
      } catch (error) {
        const http = error instanceof HttpError ? error : null;
        attempts.push({ model: model.id, result: http ? `${http.status}${http.code ? ` ${http.code}` : ""}` : (error as Error).name || "error" });
        if (http?.status === 429) restingUntil.set(model.id, Date.now() + Math.min(MAX_REST_MS, Math.max(5, http.retryAfter) * 1000));
        if (http && (http.status === 401 || http.status === 403)) throw new Unavailable("key");
      }
    }
    throw new Unavailable("models");
  }

  try {
    for (let round = 0; round <= MAX_ROUNDS; round++) {
      const lastRound = round === MAX_ROUNDS;
      const message = await next(lastRound ? "none" : "auto");
      const calls = lastRound ? [] : (message.tool_calls ?? []).slice(0, 3);

      if (!calls.length) {
        const reply = houseStyle(cleanReply(message.content), lang);
        if (!reply) break;
        attempts.push({ model: models[current]!.id, result: "ok" });
        const answer = withMenuCards({ reply, cards: tidy(cards), steps, ...(memos.length ? { memo: `[catatan sistem: ${memos.join(" | ")}]` } : {}) }, shownItems(history));
        return { ...answer, model: models[current]!.id, attempts };
      }

      messages.push({ role: "assistant", content: message.content ?? "", tool_calls: calls });
      for (const toolCall of calls) {
        const outcome = runTool(toolCall.function.name, parseArgs(toolCall.function.arguments), now);
        if (outcome.card) {
          // A newer set of slots replaces the older one, so the guest sees one choice.
          const same = cards.findIndex((card) => card.type === "slots" && outcome.card!.type === "slots");
          if (same >= 0) cards.splice(same, 1);
          cards.push(outcome.card);
        }
        if (outcome.step && !steps.includes(outcome.step)) steps.push(outcome.step);
        if (outcome.memo) memos.push(outcome.memo);
        messages.push({ role: "tool", tool_call_id: toolCall.id, content: JSON.stringify(outcome.result) });
      }
    }
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
  }
  return { cards: [], steps: [], attempts };
}

/** Slot cards are only useful while the question is open; drop them once a ticket exists. */
function tidy(cards: Card[]): Card[] {
  return cards.some((card) => card.type === "reservation") ? cards.filter((card) => card.type !== "slots") : cards;
}
