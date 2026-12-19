import assert from "node:assert/strict";
import { test } from "node:test";
import { detectLang, normalize, parseArea, parseContact, parseDate, parseItems, parseName, parseParty, parseTime } from "../src/lib/parse.ts";
import { localNow } from "../src/lib/time.ts";

// Saturday 19 December 2026, 14:30 in Bandung.
const now = localNow(new Date("2026-12-19T07:30:00Z"));

test("the cafe clock is WIB", () => {
  assert.deepEqual(now, { date: "2026-12-19", time: "14:30", minutes: 870, dow: 6 });
  assert.equal(localNow(new Date("2026-12-19T18:05:00Z")).date, "2026-12-20");
});

const parties: [string, number | undefined][] = [
  ["meja buat 4 orang", 4],
  ["untuk 2 org", 2],
  ["kami berdua", 2],
  ["bertiga aja", 3],
  ["sendirian", 1],
  ["a table for two", 2],
  ["table for 6 please", 6],
  ["we are 5 people", 5],
  ["dua belas orang", 12],
  ["empat orang", 4],
  ["buat 3", 3],
  ["jam 7 malam", undefined],
  ["besok jam 4", undefined],
];
for (const [text, expected] of parties) {
  test(`party: "${text}" → ${expected}`, () => assert.equal(parseParty(normalize(text)), expected));
}

const dates: [string, string | undefined][] = [
  ["hari ini", "2026-12-19"],
  ["malam ini jam 7", "2026-12-19"],
  ["tonight", "2026-12-19"],
  ["besok sore", "2026-12-20"],
  ["tomorrow at 7", "2026-12-20"],
  ["lusa", "2026-12-21"],
  ["hari minggu", "2026-12-20"],
  ["senin", "2026-12-21"],
  ["jumat depan", "2026-12-25"],
  ["sabtu", "2026-12-19"],
  ["sabtu depan", "2026-12-26"],
  ["malam minggu", "2026-12-19"],
  ["next friday", "2026-12-25"],
  ["24 desember", "2026-12-24"],
  ["tanggal 24", "2026-12-24"],
  ["dec 31", "2026-12-31"],
  ["2 januari", "2027-01-02"],
  ["24/12", "2026-12-24"],
  ["jam 7 malam", undefined],
  ["minggu depan", undefined],
];
for (const [text, expected] of dates) {
  test(`date: "${text}" → ${expected}`, () => assert.equal(parseDate(normalize(text), now).date, expected));
}

const times: [string, string | undefined][] = [
  ["jam 7 malam", "19:00"],
  ["jam 7", "19:00"],
  ["jam 10 pagi", "10:00"],
  ["jam 9", "09:00"],
  ["pukul 19.30", "19:30"],
  ["19:30", "19:30"],
  ["jam setengah 8 malam", "19:30"],
  ["jam 4 sore", "16:00"],
  ["jam 12 siang", "12:00"],
  ["jam 1 siang", "13:00"],
  ["7pm", "19:00"],
  ["at 7:30 pm", "19:30"],
  ["at 8", "08:00"],
  ["11 am", "11:00"],
  ["4 orang", undefined],
  ["besok", undefined],
];
for (const [text, expected] of times) {
  test(`time: "${text}" → ${expected}`, () => assert.equal(parseTime(parseDate(normalize(text), now).rest), expected));
}

test("a full sentence gives every detail", () => {
  const n = normalize("Reservasi meja buat 4 orang tanggal 24 Desember jam 7 malam di teras, atas nama Budi Santoso ya");
  const { date, rest } = parseDate(n, now);
  assert.equal(date, "2026-12-24");
  assert.equal(parseTime(rest), "19:00");
  assert.equal(parseParty(rest), 4);
  assert.equal(parseArea(n), "teras");
  assert.equal(parseName("Reservasi meja buat 4 orang tanggal 24 Desember jam 7 malam di teras, atas nama Budi Santoso ya"), "Budi Santoso");
});

test("areas", () => {
  assert.equal(parseArea(normalize("yang outdoor ya")), "teras");
  assert.equal(parseArea(normalize("indoor aja, yang ada AC")), "indoor");
  assert.equal(parseArea(normalize("private room for a meeting")), "ruang-kala");
  assert.equal(parseArea(normalize("terserah")), undefined);
});

test("names are only taken when offered", () => {
  assert.equal(parseName("atas nama Rani"), "Rani");
  assert.equal(parseName("my name is Sarah Lee"), "Sarah Lee");
  assert.equal(parseName("Can I book a table for 6 tomorrow?"), undefined);
  assert.equal(parseName("saya mau pesan kopi"), undefined);
  assert.equal(parseName("Dimas", true), "Dimas");
  assert.equal(parseName("i'm tom", true), "Tom");
  assert.equal(parseName("besok jam 7", true), undefined);
  assert.equal(parseContact("wa saya 0812-3456-7890 ya"), "081234567890");
});

test("orders keep their quantities and their order", () => {
  assert.deepEqual(parseItems(normalize("pesan 2 es kopi susu sama 1 croissant")), [
    { id: "es-kopi-susu-kala", qty: 2 },
    { id: "croissant-butter", qty: 1 },
  ]);
  assert.deepEqual(parseItems(normalize("kopi susu pandan dua, americano 1")), [
    { id: "kopi-susu-pandan", qty: 2 },
    { id: "americano", qty: 1 },
  ]);
  assert.deepEqual(parseItems(normalize("2 americano 3 latte")), [
    { id: "americano", qty: 2 },
    { id: "caffe-latte", qty: 3 },
  ]);
  assert.deepEqual(parseItems(normalize("three matcha latte and a burnt cheesecake")), [
    { id: "matcha-latte", qty: 3 },
    { id: "burnt-cheesecake", qty: 1 },
  ]);
  assert.deepEqual(parseItems(normalize("saya mau tahu jam buka")), []);
});

test("language is read from the message", () => {
  assert.equal(detectLang("jam berapa buka?"), "id");
  assert.equal(detectLang("what time do you open?"), "en");
  assert.equal(detectLang("Rani"), undefined);
});
