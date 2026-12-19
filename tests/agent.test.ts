import assert from "node:assert/strict";
import { test } from "node:test";
import { cafe } from "../src/data/cafe.ts";
import { menu } from "../src/data/menu.ts";
import { cleanReply, namedItems, runTool, toolDefinitions, withMenuCards } from "../src/lib/agent.ts";
import { rupiah } from "../src/lib/format.ts";
import { LIMIT_PER_WINDOW, originAllowed, rateLimit } from "../src/lib/guard.ts";
import { clockText, knowledgeText, systemPrompt } from "../src/lib/prompt.ts";
import { localNow } from "../src/lib/time.ts";

// Tuesday 22 December 2026, 10:00 in Bandung.
const now = localNow(new Date("2026-12-22T03:00:00Z"));

test("the model is told every item, price and id", () => {
  const text = knowledgeText();
  for (const item of menu) {
    assert.ok(text.includes(item.name), item.name);
    assert.ok(text.includes(`[id: ${item.id}]`), item.id);
    assert.ok(text.includes(rupiah(item.price, "en")), item.name);
  }
  assert.ok(text.includes(cafe.address));
  assert.ok(systemPrompt(now, "id").length < 16_000, `prompt is ${systemPrompt(now, "id").length} characters`);
});

test("the model knows what day it is", () => {
  const text = clockText(now);
  assert.match(text, /Local time is 10:00 on Tuesday, 22 December 2026/);
  assert.match(text, /OPEN now and closes at 22:00/);
  assert.match(text, /2026-12-26 = Saturday, 26 December/);
  assert.match(clockText(localNow(new Date("2026-12-22T16:00:00Z"))), /CLOSED now/);
});

test("tool definitions only offer real items and areas", () => {
  const names = toolDefinitions.map((tool) => tool.function.name);
  assert.deepEqual(names, ["show_menu_items", "check_tables", "book_table", "place_pickup_order"]);
  assert.deepEqual([...toolDefinitions[0].function.parameters.properties.item_ids.items.enum], menu.map((item) => item.id));
});

test("tools turn into cards, steps and a record", () => {
  const shown = runTool("show_menu_items", { item_ids: ["americano", "tidak-ada", "matcha-latte"] }, now);
  assert.deepEqual(shown.card, { type: "menu", items: ["americano", "matcha-latte"] });
  assert.equal(shown.step, "menu");

  const free = runTool("check_tables", { date: "2026-12-23", time: "15:00", party: 2 }, now);
  assert.equal((free.result as { ok: boolean }).ok, true);
  assert.equal(free.card, undefined);
  assert.match(free.memo!, /tersedia/);

  const booked = runTool("book_table", { name: "Rani", date: "2026-12-23", time: "15:00", party: 2 }, now);
  assert.equal(booked.card?.type, "reservation");
  assert.equal(booked.step, "booking");
  assert.match(booked.memo!, /reservasi TK-[A-Z2-9]{4} DIBUAT/);

  const refused = runTool("book_table", { name: "Rani", date: "2026-12-23", time: "15:00", party: 40 }, now);
  assert.equal((refused.result as { ok: boolean }).ok, false);
  assert.notEqual(refused.card?.type, "reservation");

  const order = runTool("place_pickup_order", { name: "Dimas", items: [{ id: "americano", qty: 2 }] }, now);
  assert.equal(order.card?.type === "order" && order.card.order.total, 48_000);

  assert.deepEqual(runTool("delete_everything", {}, now).result, { ok: false, problem: "unknown_tool" });
  assert.deepEqual(runTool("show_menu_items", { item_ids: "semua" }, now).result, { ok: false, problem: "unknown_item" });
});

test("replies are cleaned before they reach the guest", () => {
  assert.equal(cleanReply("<think>let me see</think>Halo, Kak!"), "Halo, Kak!");
  assert.equal(cleanReply("Siap.\n[catatan sistem: reservasi TK-AB12 DIBUAT]"), "Siap.");
  assert.equal(cleanReply("<think>never finished"), "");
  assert.equal(cleanReply(null), "");
});

test("only the site itself may call the chat API, within a limit", () => {
  const headers = (init: Record<string, string>) => new Headers(init);
  assert.equal(originAllowed(headers({ origin: "https://example.com", host: "example.com" })), true);
  assert.equal(originAllowed(headers({ origin: "https://evil.test", host: "example.com" })), false);
  assert.equal(originAllowed(headers({ host: "example.com" })), false);
  let last = rateLimit("203.0.113.9", 1_000);
  for (let i = 1; i < LIMIT_PER_WINDOW; i++) last = rateLimit("203.0.113.9", 1_000);
  assert.equal(last.blocked, false);
  assert.equal(rateLimit("203.0.113.9", 1_000).blocked, true);
  assert.equal(rateLimit("203.0.113.9", 1_000 + 11 * 60 * 1000).blocked, false);
});

test("items named in a reply get their cards even when the model skips the tool", () => {
  assert.deepEqual(namedItems("Coba **Es Kopi Susu Kala** atau **Kopi Susu Pandan**, dua-duanya manis."), ["es-kopi-susu-kala", "kopi-susu-pandan"]);
  assert.deepEqual(namedItems("Kami buka sampai jam 23.00."), []);

  const plain = withMenuCards({ reply: "Coba **Es Kopi Susu Kala**.", cards: [], steps: [] });
  assert.deepEqual(plain.cards, [{ type: "menu", items: ["es-kopi-susu-kala"] }]);
  assert.deepEqual(plain.steps, ["menu"]);
  assert.match(plain.memo || "", /^\[catatan sistem: kartu menu ditampilkan: es-kopi-susu-kala\]$/);

  const untouched = withMenuCards({ reply: "Kami buka sampai jam 23.00.", cards: [], steps: [] });
  assert.equal(untouched.cards.length, 0);
  assert.equal(untouched.memo, undefined);

  const everything = withMenuCards({ reply: menu.slice(0, 6).map((item) => item.name).join(", "), cards: [], steps: [] });
  assert.equal(everything.cards.length, 0, "a long list is not turned into cards");
});
