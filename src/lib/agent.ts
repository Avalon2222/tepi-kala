import { areas } from "../data/cafe.ts";
import { findItem, menu } from "../data/menu.ts";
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

const MAX_TOKENS = 700;
const MAX_ROUNDS = 4;
const DEADLINE_MS = 24_000;
const PER_CALL_MS = 12_000;

/* ---------- tool definitions ---------- */

const itemIds = menu.map((item) => item.id);
const areaIds = areas.map((area) => area.id);

export const toolDefinitions = [
  {
    type: "function",
    function: {
      name: "show_menu_items",
      description: "Show menu cards (name, price, description) to the guest. Call whenever you recommend, compare or describe specific items.",
      parameters: {
        type: "object",
        properties: { item_ids: { type: "array", items: { type: "string", enum: itemIds }, minItems: 1, maxItems: 4 } },
        required: ["item_ids"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "check_tables",
      description: "Check whether a table is free. Returns the area with room, or the problem and nearby alternatives.",
      parameters: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD, from the calendar" },
          time: { type: "string", description: "HH:MM, 24-hour" },
          party: { type: "integer", description: "Number of guests" },
          area: { type: "string", enum: areaIds, description: "Only when the guest asks for a specific area" },
        },
        required: ["date", "time", "party"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "book_table",
      description: "Create the reservation. Call only when the guest has asked to book and you have date, time, party size and their name.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string", description: "The guest's name" },
          date: { type: "string", description: "YYYY-MM-DD" },
          time: { type: "string", description: "HH:MM, 24-hour" },
          party: { type: "integer" },
          area: { type: "string", enum: areaIds },
          contact: { type: "string", description: "WhatsApp number, if the guest gave one" },
          note: { type: "string", description: "Special requests, e.g. birthday, high chair" },
        },
        required: ["name", "date", "time", "party"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "place_pickup_order",
      description: "Create a pickup order for today. Call only after the guest confirmed the order you read back and gave a name.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          items: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              properties: {
                id: { type: "string", enum: itemIds },
                qty: { type: "integer", minimum: 1, maximum: 10 },
                note: { type: "string", description: "e.g. iced, less sugar, oat milk, not spicy" },
              },
              required: ["id", "qty"],
            },
          },
          pickup_time: { type: "string", description: "HH:MM today. Leave out for as soon as possible." },
        },
        required: ["name", "items"],
      },
    },
  },
] as const;

/* ---------- running a tool ---------- */

export type ToolOutcome = { result: unknown; card?: Card; step?: Step; memo?: string };

export function runTool(name: string, args: Record<string, unknown>, now: LocalNow): ToolOutcome {
  if (name === "show_menu_items") {
    const ids = (Array.isArray(args.item_ids) ? args.item_ids : []).map(String).filter((id) => findItem(id)).slice(0, 4);
    if (!ids.length) return { result: { ok: false, problem: "unknown_item" } };
    return { result: { ok: true, shown: ids }, card: { type: "menu", items: ids }, step: "menu", memo: `kartu menu ditampilkan: ${ids.join(", ")}` };
  }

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
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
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

async function call(key: string, body: Record<string, unknown>, remainingMs: number): Promise<{ content: string | null; tool_calls?: ToolCall[] }> {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(Math.max(1000, Math.min(PER_CALL_MS, remainingMs))),
  });
  if (!response.ok) throw new HttpError(response.status);
  const data = (await response.json()) as { choices?: { message?: { content?: string | null; tool_calls?: ToolCall[] } }[] };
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

/** One full answer with one model: the model may call tools for a few rounds before it replies. */
async function converse(key: string, model: ModelChoice, base: ApiMessage[], now: LocalNow, deadline: number): Promise<Answer> {
  const messages = [...base];
  const cards: Card[] = [];
  const steps: Step[] = [];
  const memos: string[] = [];

  for (let round = 0; round <= MAX_ROUNDS; round++) {
    const remaining = deadline - Date.now();
    if (remaining < 1500) throw new Error("deadline");
    const lastRound = round === MAX_ROUNDS;
    const message = await call(
      key,
      {
        model: model.id,
        temperature: 0.3,
        max_completion_tokens: MAX_TOKENS,
        messages,
        tools: toolDefinitions,
        tool_choice: lastRound ? "none" : "auto",
        ...(model.extra || {}),
      },
      remaining,
    );

    const calls = lastRound ? [] : (message.tool_calls ?? []).slice(0, 4);
    if (!calls.length) {
      const reply = cleanReply(message.content);
      if (!reply) throw new Error("empty");
      return withMenuCards({ reply, cards, steps, ...(memos.length ? { memo: `[catatan sistem: ${memos.join(" | ")}]` } : {}) });
    }

    messages.push({ role: "assistant", content: message.content ?? "", tool_calls: calls });
    for (const toolCall of calls) {
      const outcome = runTool(toolCall.function.name, parseArgs(toolCall.function.arguments), now);
      if (outcome.card) {
        // A newer card of the same kind replaces the older one, so the guest sees one menu and one set of slots.
        const same = cards.findIndex((card) => card.type === outcome.card!.type && (card.type === "menu" || card.type === "slots"));
        if (same >= 0) cards.splice(same, 1);
        cards.push(outcome.card);
      }
      if (outcome.step && !steps.includes(outcome.step)) steps.push(outcome.step);
      if (outcome.memo) memos.push(outcome.memo);
      messages.push({ role: "tool", tool_call_id: toolCall.id, content: JSON.stringify(outcome.result) });
    }
  }
  throw new Error("rounds");
}

/** Menu items the reply names, in the order they appear. Longer names win, so "Es Kopi Susu Kala" is not also read as a shorter item. */
export function namedItems(reply: string): string[] {
  const text = reply.toLowerCase();
  const taken: { start: number; end: number; id: string }[] = [];
  for (const item of [...menu].sort((a, b) => b.name.length - a.name.length)) {
    const name = item.name.toLowerCase();
    for (let start = text.indexOf(name); start >= 0; start = text.indexOf(name, start + 1)) {
      const end = start + name.length;
      const wholeWord = !/[a-z0-9]/.test(text[start - 1] || "") && !/[a-z0-9]/.test(text[end] || "");
      if (wholeWord && !taken.some((span) => start < span.end && end > span.start)) taken.push({ start, end, id: item.id });
    }
  }
  return [...new Set(taken.sort((a, b) => a.start - b.start).map((span) => span.id))];
}

/**
 * Safety net: when the model recommends items in words but forgets to call show_menu_items,
 * the guest still gets the cards. Left alone when a ticket, receipt or slot choice is on screen.
 */
type Answer = { reply: string; cards: Card[]; steps: Step[]; memo?: string };

export function withMenuCards(result: Answer): Answer {
  if (result.cards.length) return result;
  const ids = namedItems(result.reply);
  if (!ids.length || ids.length > 4) return result;
  const note = `kartu menu ditampilkan: ${ids.join(", ")}`;
  return {
    ...result,
    cards: [{ type: "menu", items: ids }],
    steps: result.steps.includes("menu") ? result.steps : [...result.steps, "menu"],
    memo: result.memo ? result.memo.replace(/\]$/, ` | ${note}]`) : `[catatan sistem: ${note}]`,
  };
}

/** Slot cards are only useful while the question is open; drop them once a ticket exists. */
function tidy(cards: Card[]): Card[] {
  return cards.some((card) => card.type === "reservation") ? cards.filter((card) => card.type !== "slots") : cards;
}

export async function askAgent(key: string, history: ChatTurn[], uiLang: Lang, now: LocalNow = localNow()): Promise<AgentResult> {
  const deadline = Date.now() + DEADLINE_MS;
  const attempts: AgentResult["attempts"] = [];
  const base: ApiMessage[] = [{ role: "system", content: systemPrompt(now, uiLang) }, ...history.map((turn) => ({ role: turn.role, content: turn.content }) as ApiMessage)];

  for (const model of modelList()) {
    if (deadline - Date.now() < 2500) break;
    try {
      const result = await converse(key, model, base, now, deadline);
      attempts.push({ model: model.id, result: "ok" });
      return { ...result, cards: tidy(result.cards), model: model.id, attempts };
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 0;
      attempts.push({ model: model.id, result: String(status || (error as Error).message || "error") });
      if (status === 401 || status === 403) break;
    }
  }
  return { cards: [], steps: [], attempts };
}
