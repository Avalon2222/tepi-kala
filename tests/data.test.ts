import assert from "node:assert/strict";
import { test } from "node:test";
import { areas, booking, facts, hours } from "../src/data/cafe.ts";
import { categories, menu } from "../src/data/menu.ts";
import { normalize, parseItems } from "../src/lib/parse.ts";
import { toMinutes } from "../src/lib/time.ts";

test("every menu item is complete in both languages", () => {
  const ids = menu.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length, "ids are unique");
  const known = new Set(categories.map((category) => category.id));
  for (const item of menu) {
    assert.match(item.id, /^[a-z0-9-]+$/, item.id);
    assert.ok(known.has(item.category), item.id);
    assert.ok(item.price >= 15_000 && item.price <= 60_000 && item.price % 1000 === 0, `${item.id} price`);
    assert.ok(item.desc.id.length > 25 && item.desc.en.length > 25, `${item.id} description`);
    assert.notEqual(item.desc.id, item.desc.en, item.id);
    assert.ok(item.tags.length > 0, `${item.id} tags`);
  }
  for (const category of categories) assert.ok(menu.some((item) => item.category === category.id), category.id);
});

test("each item is found by its own name and aliases, and by nothing else", () => {
  for (const item of menu) {
    for (const name of [item.name, ...(item.aliases ?? [])]) {
      assert.deepEqual(parseItems(normalize(`2 ${name}`)), [{ id: item.id, qty: 2 }], `"${name}" → ${item.id}`);
    }
  }
});

test("opening hours and seating make sense", () => {
  for (let dow = 0; dow < 7; dow++) {
    const day = hours[dow]!;
    assert.ok(toMinutes(day.close) - toMinutes(day.open) >= 10 * 60, `day ${dow}`);
  }
  assert.ok(areas.every((area) => area.seats >= booking.maxParty));
  assert.ok(facts.every((fact) => fact.text.id.length > 30 && fact.text.en.length > 30));
});
