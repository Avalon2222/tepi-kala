import assert from "node:assert/strict";
import { test } from "node:test";
import { booking } from "../src/data/cafe.ts";
import { findItem } from "../src/data/menu.ts";
import { addDays, localNow, toMinutes } from "../src/lib/time.ts";
import { bookTable, checkTables, occupancy, placeOrder } from "../src/lib/tools.ts";

// Saturday 19 December 2026, 14:30 in Bandung.
const now = localNow(new Date("2026-12-19T07:30:00Z"));
const tuesday = "2026-12-22";

test("occupancy stays between empty and full, and is stable", () => {
  for (let day = 0; day < 14; day++) {
    for (let minutes = 8 * 60; minutes <= 21 * 60; minutes += 30) {
      for (const area of ["indoor", "teras", "ruang-kala"] as const) {
        const value = occupancy(addDays(now.date, day), minutes, area);
        assert.ok(value >= 0 && value <= 1);
        assert.equal(value, occupancy(addDays(now.date, day), minutes, area));
      }
    }
  }
});

test("a quiet weekday afternoon has room", () => {
  const check = checkTables({ date: tuesday, time: "15:00", party: 2 }, now);
  assert.equal(check.ok, true);
  assert.ok(check.area === "indoor" || check.area === "teras");
});

test("requests outside the rules are refused with the reason", () => {
  const problem = (request: Record<string, unknown>) => checkTables(request, now).problem;
  assert.equal(problem({ date: "2026-12-18", time: "19:00", party: 2 }), "past");
  assert.equal(problem({ date: now.date, time: "10:00", party: 2 }), "past");
  assert.equal(problem({ date: addDays(now.date, booking.daysAhead + 1), time: "19:00", party: 2 }), "too_far");
  assert.equal(problem({ date: tuesday, time: "07:00", party: 2 }), "closed");
  assert.equal(problem({ date: tuesday, time: "21:30", party: 2 }), "too_late");
  assert.equal(problem({ date: tuesday, time: "19:00", party: 13 }), "party_too_big");
  assert.equal(problem({ date: tuesday, time: "19:00", party: 0 }), "party_too_small");
  assert.equal(problem({ date: tuesday, time: "19:00", party: 3, area: "ruang-kala" }), "room_needs_six");
  assert.equal(problem({ date: "nanti", time: "19:00", party: 2 }), "bad_date");
  assert.equal(problem({ date: "2026-02-30", time: "19:00", party: 2 }), "bad_date");
  assert.equal(problem({ date: tuesday, time: "7 malam", party: 2 }), "bad_time");
});

test("every alternative offered can really be booked", () => {
  let offered = 0;
  for (let day = 0; day <= booking.daysAhead; day++) {
    for (const time of ["12:30", "19:00", "19:30", "20:00"]) {
      for (const party of [2, 4, 8]) {
        const date = addDays(now.date, day);
        const check = checkTables({ date, time, party }, now);
        if (check.ok) continue;
        for (const option of check.alternatives) {
          offered++;
          const again = checkTables({ date: option.date, time: option.time, party, area: option.area }, now);
          assert.equal(again.ok, true, `${date} ${option.time} ${option.area} for ${party}`);
          assert.equal(again.area, option.area);
        }
      }
    }
  }
  assert.ok(offered > 10, "busy slots exist and come with alternatives");
});

test("times are booked on the half hour", () => {
  assert.equal(checkTables({ date: tuesday, time: "15:10", party: 2 }, now).time, "15:00");
  assert.equal(checkTables({ date: tuesday, time: "15:20", party: 2 }, now).time, "15:30");
});

test("a reservation needs a name and returns a ticket", () => {
  assert.deepEqual(bookTable({ date: tuesday, time: "15:00", party: 2 }, now), { ok: false, problem: "name_missing" });
  const booked = bookTable({ name: "  Rani <b>Putri</b> ", date: tuesday, time: "15:00", party: 2, contact: "0812 3456 7890", note: "ulang tahun" }, now);
  assert.equal(booked.ok, true);
  if (!booked.ok) return;
  assert.match(booked.ticket.code, /^TK-[A-Z2-9]{4}$/);
  assert.equal(booked.ticket.name, "Rani b Putri /b");
  assert.equal(booked.ticket.time, "15:00");
  assert.equal(booked.ticket.note, "ulang tahun");
  const full = bookTable({ name: "Rani", date: tuesday, time: "19:00", party: 13 }, now);
  assert.equal(full.ok, false);
});

test("an order is priced from the menu, never from the request", () => {
  const placed = placeOrder({ name: "Dimas", items: [{ id: "es-kopi-susu-kala", qty: 2, price: 1 }, { id: "croissant-butter", qty: 1 }, { id: "es-kopi-susu-kala", qty: 1 }] }, now);
  assert.equal(placed.ok, true);
  if (!placed.ok) return;
  assert.match(placed.order.code, /^TP-[A-Z2-9]{4}$/);
  assert.equal(placed.order.total, 3 * findItem("es-kopi-susu-kala")!.price + findItem("croissant-butter")!.price);
  assert.equal(placed.order.lines.length, 2);
  assert.equal(placed.order.pickupTime, "14:45");
  assert.ok(toMinutes(placed.order.pickupTime) - now.minutes >= 15);
});

test("orders that cannot be made say why", () => {
  const problem = (request: Record<string, unknown>, at = now) => {
    const result = placeOrder(request, at);
    return result.ok ? "ok" : result.problem;
  };
  assert.equal(problem({ items: [{ id: "americano", qty: 1 }] }), "name_missing");
  assert.equal(problem({ name: "Dimas", items: [] }), "empty");
  assert.equal(problem({ name: "Dimas", items: [{ id: "es-teler", qty: 1 }] }), "unknown_item");
  assert.equal(problem({ name: "Dimas", items: [{ id: "americano", qty: 40 }] }), "bad_quantity");
  assert.equal(problem({ name: "Dimas", items: [{ id: "americano", qty: 1 }], pickup_time: "sore" }), "bad_time");
  assert.equal(problem({ name: "Dimas", items: [{ id: "americano", qty: 1 }], pickup_time: "23:30" }), "closed");
  const lateNight = localNow(new Date("2026-12-19T15:30:00Z")); // 22:30, kitchen closed at 22:00
  assert.equal(problem({ name: "Dimas", items: [{ id: "nasi-goreng-kampung", qty: 1 }] }, lateNight), "kitchen_closed");
  assert.equal(problem({ name: "Dimas", items: [{ id: "americano", qty: 1 }] }, lateNight), "ok");
  const afterHours = localNow(new Date("2026-12-19T16:30:00Z")); // 23:30, after closing
  assert.equal(problem({ name: "Dimas", items: [{ id: "americano", qty: 1 }] }, afterHours), "closed");
  const early = localNow(new Date("2026-12-19T23:00:00Z")); // 06:00 Sunday, before opening: ready after opening
  const placed = placeOrder({ name: "Dimas", items: [{ id: "americano", qty: 1 }] }, early);
  assert.equal(placed.ok && placed.order.pickupTime, "08:15");
});
