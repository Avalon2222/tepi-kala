import assert from "node:assert/strict";
import { test } from "node:test";
import { cafe } from "../src/data/cafe.ts";
import { menu } from "../src/data/menu.ts";
import { cleanReply, houseStyle, namedItems, replyLanguage, runTool, shownItems, toolDefinitions, withMenuCards } from "../src/lib/agent.ts";
import { LIMIT_PER_WINDOW, originAllowed, rateLimit } from "../src/lib/guard.ts";
import { clockText, knowledgeText, systemPrompt } from "../src/lib/prompt.ts";
import { localNow } from "../src/lib/time.ts";

// Tuesday 22 December 2026, 10:00 in Bandung.
const now = localNow(new Date("2026-12-22T03:00:00Z"));

test("the model is told every item and price, in a prompt small enough for the free tier", () => {
  const text = knowledgeText();
  for (const item of menu) {
    assert.ok(text.includes(`- ${item.name}, ${item.price / 1000}: `), item.name);
  }
  assert.ok(text.includes(cafe.address));
  assert.match(text, /Mon-Thu 08:00-22:00, Fri-Sat 08:00-23:00, Sun 08:00-21:00/);
  assert.match(text, /Gado-gado Mangkok, 34: .*\| nuts\)/);
  const size = systemPrompt(now, "id").length + JSON.stringify(toolDefinitions).length;
  assert.ok(size < 12_000, `prompt and tools are ${size} characters`);
});

test("the model knows what day it is", () => {
  const text = clockText(now);
  assert.match(text, /Local time is 10:00 on Tuesday, 22 December 2026/);
  assert.match(text, /OPEN now and closes at 22:00/);
  assert.match(text, /Tue 2026-12-22 \(today\), Wed 2026-12-23 \(tomorrow\)/);
  assert.match(text, /Sat 2026-12-26/);
  assert.match(clockText(localNow(new Date("2026-12-22T16:00:00Z"))), /CLOSED now/);
});

test("the model gets three small tools", () => {
  assert.deepEqual(toolDefinitions.map((tool) => tool.function.name), ["check_tables", "book_table", "place_pickup_order"]);
});

test("tools turn into cards, steps and a record", () => {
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

  // The model writes menu names, not ids.
  const byName = runTool("place_pickup_order", { name: "Dimas", items: [{ item: "Es Kopi Susu Kala", qty: 2 }, { item: "croissant butter", qty: 1 }] }, now);
  assert.equal(byName.card?.type === "order" && byName.card.order.total, 76_000);
  const unknown = runTool("place_pickup_order", { name: "Dimas", items: [{ item: "Es Teh Manis", qty: 1 }] }, now);
  assert.deepEqual(unknown.result, { ok: false, problem: "unknown_item", detail: "Es Teh Manis" });

  assert.deepEqual(runTool("delete_everything", {}, now).result, { ok: false, problem: "unknown_tool" });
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

test("items the reply names get their cards", () => {
  assert.deepEqual(namedItems("Coba **Es Kopi Susu Kala** atau **Kopi Susu Pandan**, dua-duanya manis."), ["es-kopi-susu-kala", "kopi-susu-pandan"]);
  assert.deepEqual(namedItems("Kami buka sampai jam 23.00."), []);

  const plain = withMenuCards({ reply: "Coba **Es Kopi Susu Kala**.", cards: [], steps: [] });
  assert.deepEqual(plain.cards, [{ type: "menu", items: ["es-kopi-susu-kala"] }]);
  assert.deepEqual(plain.steps, ["menu"]);
  assert.equal(plain.memo, "[catatan sistem: kartu menu ditampilkan: Es Kopi Susu Kala]");

  const ingredient = withMenuCards({ reply: "- **Es Kopi Susu Kala**: espresso dengan susu segar\n- **Mocha Kala**: espresso dan cokelat", cards: [], steps: [] });
  assert.deepEqual(ingredient.cards, [{ type: "menu", items: ["es-kopi-susu-kala", "mocha-kala"] }], "only the names in bold count");
  const noBold = withMenuCards({ reply: "Americano kami Rp 24.000, Kak.", cards: [], steps: [] });
  assert.deepEqual(noBold.cards, [{ type: "menu", items: ["americano"] }]);

  const untouched = withMenuCards({ reply: "Kami buka sampai jam 23.00.", cards: [], steps: [] });
  assert.equal(untouched.cards.length, 0);
  assert.equal(untouched.memo, undefined);

  const everything = withMenuCards({ reply: menu.slice(0, 6).map((item) => item.name).join(", "), cards: [], steps: [] });
  assert.equal(everything.cards.length, 0, "a long list is not turned into cards");
});

test("cards the guest has already seen are not shown again", () => {
  const history = [
    { role: "user" as const, content: "rekomendasi dong" },
    { role: "assistant" as const, content: `Coba **Es Kopi Susu Kala** atau **Kopi Susu Pandan**.\n${"[catatan sistem: kartu menu ditampilkan: Es Kopi Susu Kala, Kopi Susu Pandan]"}` },
    { role: "user" as const, content: "pesan 2 es kopi susu kala" },
  ];
  assert.deepEqual(shownItems(history), ["es-kopi-susu-kala", "kopi-susu-pandan"]);

  const readBack = withMenuCards({ reply: "2 **Es Kopi Susu Kala** untuk pickup, benar, Kak?", cards: [], steps: [] }, shownItems(history));
  assert.equal(readBack.cards.length, 0);

  const oneNew = withMenuCards({ reply: "Bisa, **Es Kopi Susu Kala** cocok dengan **Croissant Butter**.", cards: [], steps: [] }, shownItems(history));
  assert.deepEqual(oneNew.cards, [{ type: "menu", items: ["es-kopi-susu-kala", "croissant-butter"] }]);

  const ticket = withMenuCards({ reply: "Pesanan **Es Kopi Susu Kala** masuk.", cards: [{ type: "menu", items: ["americano"] }], steps: [] });
  assert.deepEqual(ticket.cards, [{ type: "menu", items: ["americano"] }], "other cards are left alone");
});

test("Indonesian replies use the house time format", () => {
  assert.equal(houseStyle("Meja untuk 4 orang jam 15:00 sudah saya catat, Kak.", "id"), "Meja untuk 4 orang jam 15.00 sudah saya catat, Kak.");
  assert.equal(houseStyle("Your table for four at 3:00 pm is booked, see you then.", "id"), "Your table for four at 3:00 pm is booked, see you then.");
  assert.equal(houseStyle("TK-8ZQF, 19:30", "id"), "TK-8ZQF, 19.30");
});

test("the reply follows the guest's language, not the page's", () => {
  assert.equal(replyLanguage([{ role: "user", content: "Hi! Is there parking, and what time do you close today?" }], "id"), "en");
  assert.equal(replyLanguage([{ role: "user", content: "lagi buka nggak?" }], "en"), "id");
  assert.equal(
    replyLanguage(
      [
        { role: "user", content: "Can I book a table for two tomorrow?" },
        { role: "assistant", content: "Sure, what time?" },
        { role: "user", content: "7 pm" },
      ],
      "id",
    ),
    "en",
  );
  assert.equal(replyLanguage([{ role: "user", content: "ok" }], "id"), "id");
  assert.match(systemPrompt(now, "en"), /reply in English\.$/);
});
