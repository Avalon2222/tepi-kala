import { areas, booking, KITCHEN_CLOSES_BEFORE_MIN, pickup } from "../data/cafe.ts";
import type { AreaId } from "../data/cafe.ts";
import { findItem, resolveItem } from "../data/menu.ts";
import { addDays, daysBetween, dayOfWeek, fromMinutes, hoursFor, isDate, isTime, localNow, toMinutes } from "./time.ts";
import type { LocalNow } from "./time.ts";
import type { Order, OrderLine, Reservation, SlotOption } from "./types.ts";

/**
 * The cafe's "back office": table availability, reservations and pickup orders.
 * In a real project these functions would read and write the owner's own systems
 * (a spreadsheet, a booking tool, the cashier). Here they follow fixed rules so the
 * demo behaves like a busy cafe without storing anything.
 */

/* ---------- small helpers ---------- */

/** A stable number between 0 and 1 for a piece of text. */
function hash01(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10_000) / 10_000;
}

function code(prefix: string, seed: string): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 4; i++) out += alphabet[Math.floor(hash01(`${seed}:${i}`) * alphabet.length)];
  return `${prefix}-${out}`;
}

function clean(text: unknown, max: number): string {
  return String(text ?? "")
    .replace(/[\u0000-\u001f<>[\]{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function isArea(value: unknown): value is AreaId {
  return areas.some((area) => area.id === value);
}

/* ---------- tables ---------- */

/** How full an area is at a given slot, from 0 (empty) to 1 (full). Lunch and dinner peak; weekends are busier. */
export function occupancy(date: string, minutes: number, area: AreaId): number {
  const dow = dayOfWeek(date);
  const weekend = dow === 0 || dow === 5 || dow === 6;
  const hour = minutes / 60;
  const lunch = Math.exp(-((hour - 12.5) ** 2) / 1.6);
  const dinner = Math.exp(-((hour - 19.25) ** 2) / 1.8);
  const base = 0.22 + 0.38 * lunch + (weekend ? 0.62 : 0.4) * dinner + (weekend ? 0.1 : 0);
  const noise = (hash01(`${date}|${minutes}|${area}`) - 0.5) * 0.3;
  return Math.max(0, Math.min(1, base + noise));
}

function seatsFree(date: string, minutes: number, area: AreaId): number {
  const info = areas.find((entry) => entry.id === area)!;
  if (area === "ruang-kala") return occupancy(date, minutes, area) > 0.62 ? 0 : info.seats;
  return Math.floor(info.seats * (1 - occupancy(date, minutes, area)));
}

export type TableProblem =
  | "bad_date"
  | "bad_time"
  | "past"
  | "too_far"
  | "closed"
  | "too_late"
  | "party_too_big"
  | "party_too_small"
  | "room_needs_six"
  | "full";

export type TableCheck = {
  ok: boolean;
  problem?: TableProblem;
  date: string;
  time: string;
  party: number;
  /** The area that has room. Set when ok. */
  area?: AreaId;
  /** Other options when the request cannot be met as asked. */
  alternatives: SlotOption[];
  open?: string;
  lastSeating?: string;
};

type TableRequest = { date?: unknown; time?: unknown; party?: unknown; area?: unknown };

/** Areas tried when the guest has no preference. The private room is only offered on request. */
const DEFAULT_AREAS: AreaId[] = ["indoor", "teras"];

function fits(date: string, minutes: number, area: AreaId, party: number): boolean {
  if (area === "ruang-kala" && party < booking.privateRoomMin) return false;
  return seatsFree(date, minutes, area) >= party;
}

export function checkTables(request: TableRequest, now: LocalNow = localNow()): TableCheck {
  const party = Math.round(Number(request.party));
  const date = isDate(request.date) ? request.date : "";
  const rawTime = isTime(request.time) ? request.time : "";
  const result: TableCheck = { ok: false, date, time: rawTime, party: Number.isFinite(party) ? party : 0, alternatives: [] };

  if (!date) return { ...result, problem: "bad_date" };
  if (!rawTime) return { ...result, problem: "bad_time" };
  if (!Number.isFinite(party) || party < 1) return { ...result, problem: "party_too_small" };
  if (party > booking.maxParty) return { ...result, problem: "party_too_big" };

  const ahead = daysBetween(now.date, date);
  if (ahead < 0) return { ...result, problem: "past" };
  if (ahead > booking.daysAhead) return { ...result, problem: "too_far" };

  const day = hoursFor(date);
  const open = toMinutes(day.open);
  const lastSeating = toMinutes(day.close) - booking.lastSeatingBeforeCloseMin;
  result.open = day.open;
  result.lastSeating = fromMinutes(lastSeating);

  // Reservations are taken on the half hour.
  const minutes = Math.round(toMinutes(rawTime) / booking.slotMinutes) * booking.slotMinutes;
  result.time = fromMinutes(Math.min(minutes, 23 * 60 + 30));

  const wanted: AreaId | undefined = isArea(request.area) ? request.area : undefined;
  if (wanted === "ruang-kala" && party < booking.privateRoomMin) {
    return { ...result, problem: "room_needs_six", alternatives: suggest(date, minutes, party, undefined, now, open, lastSeating) };
  }

  if (minutes < open) return { ...result, problem: "closed", alternatives: suggest(date, open, party, wanted, now, open, lastSeating) };
  if (minutes > lastSeating) return { ...result, problem: "too_late", alternatives: suggest(date, lastSeating, party, wanted, now, open, lastSeating) };
  if (ahead === 0 && minutes < now.minutes) return { ...result, problem: "past", alternatives: suggest(date, now.minutes + 30, party, wanted, now, open, lastSeating) };

  const candidates = wanted ? [wanted] : DEFAULT_AREAS;
  const area = candidates.find((entry) => fits(date, minutes, entry, party));
  if (area) return { ...result, ok: true, area };

  return { ...result, problem: "full", alternatives: suggest(date, minutes, party, wanted, now, open, lastSeating) };
}

/** Up to four nearby options: the same area at other times first, then other areas at the same time. */
function suggest(date: string, minutes: number, party: number, wanted: AreaId | undefined, now: LocalNow, open: number, lastSeating: number): SlotOption[] {
  const options: SlotOption[] = [];
  const earliest = daysBetween(now.date, date) === 0 ? Math.max(open, now.minutes) : open;
  const usable = (slot: number) => slot >= earliest && slot <= lastSeating;
  const push = (slot: number, area: AreaId) => {
    if (options.length >= 4 || !usable(slot) || !fits(date, slot, area, party)) return;
    if (options.some((option) => option.time === fromMinutes(slot) && option.area === area)) return;
    options.push({ date, time: fromMinutes(slot), area });
  };
  const start = Math.round(minutes / booking.slotMinutes) * booking.slotMinutes;
  const preferred: AreaId[] = wanted ? [wanted] : DEFAULT_AREAS;
  const others: AreaId[] = (wanted ? DEFAULT_AREAS : []).filter((area) => area !== wanted);
  if (usable(start)) for (const area of others) push(start, area);
  for (const step of [0, 1, -1, 2, -2, 3, -3, 4]) {
    for (const area of preferred) push(start + step * booking.slotMinutes, area);
  }
  for (const step of [1, -1, 2, -2]) {
    for (const area of others) push(start + step * booking.slotMinutes, area);
  }
  return options.sort((a, b) => Math.abs(toMinutes(a.time) - minutes) - Math.abs(toMinutes(b.time) - minutes));
}

/* ---------- reservations ---------- */

export type BookingResult = { ok: true; ticket: Reservation } | { ok: false; problem: TableProblem | "name_missing"; check?: TableCheck };

type BookingRequest = TableRequest & { name?: unknown; contact?: unknown; note?: unknown };

export function bookTable(request: BookingRequest, now: LocalNow = localNow()): BookingResult {
  const name = clean(request.name, 40);
  if (name.length < 2) return { ok: false, problem: "name_missing" };
  const check = checkTables(request, now);
  if (!check.ok || !check.area) return { ok: false, problem: check.problem ?? "full", check };
  const contact = clean(request.contact, 30);
  const note = clean(request.note, 120);
  const ticket: Reservation = {
    code: code("TK", `${name}|${check.date}|${check.time}|${check.party}|${check.area}|${now.date}|${now.time}`),
    name,
    date: check.date,
    time: check.time,
    party: check.party,
    area: check.area,
    ...(contact ? { contact } : {}),
    ...(note ? { note } : {}),
  };
  return { ok: true, ticket };
}

/* ---------- pickup orders ---------- */

export type OrderProblem = "name_missing" | "empty" | "unknown_item" | "bad_quantity" | "too_many" | "closed" | "kitchen_closed" | "bad_time";

export type OrderResult =
  | { ok: true; order: Order }
  | { ok: false; problem: OrderProblem; detail?: string; open?: string; close?: string; kitchenCloses?: string };

type OrderRequest = { name?: unknown; items?: unknown; pickup_time?: unknown };

export function placeOrder(request: OrderRequest, now: LocalNow = localNow()): OrderResult {
  const name = clean(request.name, 40);
  if (name.length < 2) return { ok: false, problem: "name_missing" };

  const raw = Array.isArray(request.items) ? request.items : [];
  if (!raw.length) return { ok: false, problem: "empty" };
  if (raw.length > pickup.maxLines) return { ok: false, problem: "too_many" };

  const lines: OrderLine[] = [];
  for (const entry of raw as { id?: unknown; item?: unknown; qty?: unknown; note?: unknown }[]) {
    const asked = entry?.item ?? entry?.id ?? "";
    const item = resolveItem(String(asked));
    if (!item) return { ok: false, problem: "unknown_item", detail: clean(asked, 40) };
    const qty = Math.round(Number(entry?.qty ?? 1));
    if (!Number.isFinite(qty) || qty < 1 || qty > pickup.maxItemsPerLine) return { ok: false, problem: "bad_quantity", detail: item.name };
    const note = clean(entry?.note, 80);
    const existing = lines.find((line) => line.id === item.id && (line.note ?? "") === note);
    if (existing) existing.qty = Math.min(pickup.maxItemsPerLine, existing.qty + qty);
    else lines.push({ id: item.id, name: item.name, qty, price: item.price, ...(note ? { note } : {}) });
  }

  const day = hoursFor(now.date);
  const open = toMinutes(day.open);
  const close = toMinutes(day.close);
  const kitchenCloses = close - KITCHEN_CLOSES_BEFORE_MIN;
  const hoursInfo = { open: day.open, close: day.close, kitchenCloses: fromMinutes(kitchenCloses) };

  let ready: number;
  if (request.pickup_time === undefined || request.pickup_time === null || request.pickup_time === "") {
    ready = Math.max(now.minutes, open) + pickup.readyMinutes;
  } else if (isTime(request.pickup_time)) {
    ready = toMinutes(request.pickup_time);
    if (ready < now.minutes + pickup.readyMinutes - 5) ready = now.minutes + pickup.readyMinutes;
  } else {
    return { ok: false, problem: "bad_time", ...hoursInfo };
  }
  // Round up to the next five minutes so the kitchen gets a tidy time.
  ready = Math.ceil(ready / 5) * 5;

  if (now.minutes >= close || ready >= close || ready < open + pickup.readyMinutes) return { ok: false, problem: "closed", ...hoursInfo };
  const hasFood = lines.some((line) => ["makanan", "camilan"].includes(findItem(line.id)!.category));
  if (hasFood && ready - pickup.readyMinutes >= kitchenCloses) return { ok: false, problem: "kitchen_closed", ...hoursInfo };

  const total = lines.reduce((sum, line) => sum + line.price * line.qty, 0);
  const order: Order = {
    code: code("TP", `${name}|${now.date}|${now.time}|${lines.map((line) => `${line.id}x${line.qty}`).join(",")}`),
    name,
    date: now.date,
    pickupTime: fromMinutes(ready),
    lines,
    total,
  };
  return { ok: true, order };
}

/** The next seven days, for prompts and date pickers. */
export function upcomingDates(now: LocalNow, count = 8): string[] {
  return Array.from({ length: count }, (_, index) => addDays(now.date, index));
}
