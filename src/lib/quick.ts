import { areas, booking, cafe, facts, hours, KITCHEN_CLOSES_BEFORE_MIN, pickup } from "../data/cafe.ts";
import type { AreaId } from "../data/cafe.ts";
import { allergenLabels, categories, findItem, menu } from "../data/menu.ts";
import type { Allergen, Category, MenuItem, Tag } from "../data/menu.ts";
import { rupiah } from "./format.ts";
import { detectLang, normalize, parseArea, parseContact, parseDate, parseItems, parseName, parseParty, parseTime } from "./parse.ts";
import type { ParsedItem } from "./parse.ts";
import { dayNames, formatTime, localNow, openStatus, relativeDate, toMinutes } from "./time.ts";
import type { LocalNow } from "./time.ts";
import { bookTable, checkTables, isArea, placeOrder } from "./tools.ts";
import type { TableCheck } from "./tools.ts";
import type { Card, ChatReply, ChatTurn, Lang, Step } from "./types.ts";

/**
 * The quick-answer mode: the same assistant without a language model. It reads
 * keywords and details from the message, then uses the same cafe tools as the AI mode.
 * It answers when no API key is set or the model is unavailable, so the chat never goes dark.
 */

type Answer = Omit<ChatReply, "mode">;
type Flow =
  | { kind: "reservasi"; date?: string; time?: string; party?: number; area?: AreaId; name?: string; contact?: string; ask?: string }
  | { kind: "pesanan"; items: ParsedItem[]; name?: string; ask?: string };

const areaName = (id: AreaId) => areas.find((area) => area.id === id)!.name;

/* ---------- flow memory: carried in the internal record of the previous reply ---------- */

function writeFlow(flow: Flow): string {
  const parts: string[] = [`alur=${flow.kind}`];
  if (flow.kind === "reservasi") {
    if (flow.date) parts.push(`tanggal=${flow.date}`);
    if (flow.time) parts.push(`jam=${flow.time}`);
    if (flow.party) parts.push(`orang=${flow.party}`);
    if (flow.area) parts.push(`area=${flow.area}`);
    if (flow.name) parts.push(`nama=${flow.name}`);
    if (flow.contact) parts.push(`kontak=${flow.contact}`);
  } else {
    if (flow.items.length) parts.push(`item=${flow.items.map((item) => `${item.id}*${item.qty}`).join(",")}`);
    if (flow.name) parts.push(`nama=${flow.name}`);
  }
  if (flow.ask) parts.push(`tanya=${flow.ask}`);
  return `[catatan sistem: ${parts.join("; ")}]`;
}

export function readFlow(history: ChatTurn[]): Flow | undefined {
  const previous = [...history].reverse().find((turn) => turn.role === "assistant");
  const match = previous?.content.match(/\[catatan sistem: (alur=[^\]]*)\]/);
  if (!match) return undefined;
  const fields = Object.fromEntries(
    match[1]!.split(";").map((part) => {
      const [key, ...value] = part.trim().split("=");
      return [key, value.join("=")];
    }),
  ) as Record<string, string>;
  if (fields.alur === "reservasi") {
    const party = Number(fields.orang);
    return {
      kind: "reservasi",
      ...(fields.tanggal ? { date: fields.tanggal } : {}),
      ...(fields.jam ? { time: fields.jam } : {}),
      ...(Number.isFinite(party) && party > 0 ? { party } : {}),
      ...(isArea(fields.area) ? { area: fields.area } : {}),
      ...(fields.nama ? { name: fields.nama } : {}),
      ...(fields.kontak ? { contact: fields.kontak } : {}),
      ...(fields.tanya ? { ask: fields.tanya } : {}),
    };
  }
  if (fields.alur === "pesanan") {
    const items = (fields.item || "")
      .split(",")
      .map((entry) => {
        const [id, qty] = entry.split("*");
        return { id: id || "", qty: Number(qty) || 1 };
      })
      .filter((entry) => findItem(entry.id));
    return { kind: "pesanan", items, ...(fields.nama ? { name: fields.nama } : {}), ...(fields.tanya ? { ask: fields.tanya } : {}) };
  }
  return undefined;
}

/* ---------- reservations ---------- */

function problemText(check: TableCheck, lang: Lang, today: string): string {
  const id = lang === "id";
  const when = `${relativeDate(check.date || today, today, lang)}`;
  switch (check.problem) {
    case "party_too_big":
      return id
        ? `Untuk rombongan lebih dari ${booking.maxParty} orang, tim kami yang atur langsung supaya tempatnya pas. Boleh tinggalkan nama dan nomor WhatsApp, nanti dihubungi di jam buka.`
        : `For groups over ${booking.maxParty}, our team arranges it directly so the space fits. Leave a name and a WhatsApp number and they will get back to you during opening hours.`;
    case "past":
      return id ? "Jam itu sudah lewat, Kak. Mau jam berapa?" : "That time has already passed. What time would you like instead?";
    case "too_far":
      return id ? `Reservasi dibuka sampai ${booking.daysAhead} hari ke depan. Mau tanggal yang lebih dekat?` : `Reservations open up to ${booking.daysAhead} days ahead. Would a closer date work?`;
    case "closed":
      return id ? `Kami baru buka jam **${formatTime(check.open!, lang)}** ${when}.` : `We open at **${formatTime(check.open!, lang)}** ${when}.`;
    case "too_late":
      return id
        ? `Reservasi terakhir ${when} jam **${formatTime(check.lastSeating!, lang)}**, supaya masih sempat santai sebelum tutup.`
        : `The last seating ${when} is at **${formatTime(check.lastSeating!, lang)}**, so there is still time to enjoy it before closing.`;
    case "room_needs_six":
      return id ? `Ruang Kala untuk ${booking.privateRoomMin} sampai 12 orang. Untuk ${check.party} orang, Indoor atau Teras lebih pas.` : `Ruang Kala is for ${booking.privateRoomMin} to 12 people. For ${check.party}, Indoor or the Teras fits better.`;
    case "full":
      return id
        ? `Maaf Kak, jam **${formatTime(check.time, lang)}** ${when} sudah penuh untuk ${check.party} orang.`
        : `Sorry, **${formatTime(check.time, lang)}** ${when} is fully booked for ${check.party}.`;
    default:
      return id ? "Tanggal atau jamnya belum terbaca. Boleh tulis ulang, misalnya \"Sabtu jam 19.00\"?" : "I could not read the date or time. Could you write it again, like \"Saturday 7 pm\"?";
  }
}

function reservationFlow(flow: Extract<Flow, { kind: "reservasi" }>, lang: Lang, now: LocalNow): Answer {
  const id = lang === "id";
  const steps: Step[] = [];
  const cards: Card[] = [];
  const done = (reply: string, next?: Flow): Answer => ({ reply, cards, steps, ...(next ? { memo: writeFlow(next) } : {}) });

  if (flow.party && flow.party > booking.maxParty) {
    return done(problemText({ ok: false, problem: "party_too_big", date: "", time: "", party: flow.party, alternatives: [] }, lang, now.date));
  }
  if (!flow.party) return done(id ? "Siap, Kak. Untuk berapa orang?" : "Happy to. How many people?", { ...flow, ask: "orang" });
  if (!flow.date) return done(id ? `Untuk ${flow.party} orang, mau hari apa?` : `For ${flow.party}. Which day?`, { ...flow, ask: "tanggal" });
  if (!flow.time) {
    return done(id ? `${capital(relativeDate(flow.date, now.date, lang))}, jam berapa?` : `${capital(relativeDate(flow.date, now.date, lang))}. What time?`, { ...flow, ask: "jam" });
  }

  const check = checkTables(flow, now);
  steps.push("tables");
  if (!check.ok) {
    const lead = problemText(check, lang, now.date);
    if (check.problem === "party_too_big") return done(lead);
    if (check.alternatives.length) {
      cards.push({ type: "slots", party: check.party, options: check.alternatives });
      const tail = id ? "Pilihan terdekat yang masih ada:" : "The closest options still open:";
      return done(`${lead} ${tail}`, { ...flow, time: undefined, area: undefined, ask: "jam" });
    }
    const retry = check.problem === "too_far" || check.problem === "bad_date" ? { ...flow, date: undefined, ask: "tanggal" } : { ...flow, time: undefined, ask: "jam" };
    return done(lead, retry);
  }

  const summary = id
    ? `**${capital(relativeDate(check.date, now.date, lang))}** jam **${formatTime(check.time, lang)}** untuk **${check.party} orang** di **${areaName(check.area!)}**`
    : `**${capital(relativeDate(check.date, now.date, lang))}** at **${formatTime(check.time, lang)}** for **${check.party}** in **${areaName(check.area!)}**`;

  if (!flow.name) {
    return done(id ? `Masih ada meja: ${summary}. Atas nama siapa, Kak?` : `There is a table: ${summary}. What name should I put it under?`, {
      ...flow,
      time: check.time,
      area: check.area,
      ask: "nama",
    });
  }

  const booked = bookTable({ ...flow, area: check.area }, now);
  if (!booked.ok) return done(id ? "Maaf, reservasinya belum berhasil dibuat. Boleh coba jam lain?" : "Sorry, I could not create that reservation. Could we try another time?", { ...flow, time: undefined, ask: "jam" });
  steps.push("booking");
  cards.push({ type: "reservation", ticket: booked.ticket });
  const t = booked.ticket;
  const reply = id
    ? `Sudah saya catat, Kak ${t.name}. Kode reservasinya **${t.code}**. Meja kami tahan ${booking.holdMinutes} menit dari jam reservasi. Sampai ketemu di ${cafe.short}!`
    : `All set, ${t.name}. Your reservation code is **${t.code}**. We hold the table for ${booking.holdMinutes} minutes from the booked time. See you at ${cafe.short}!`;
  return { reply, cards, steps, memo: `[catatan sistem: reservasi ${t.code} DIBUAT: ${t.name}, ${t.date} ${t.time}, ${t.party} orang, ${t.area}]` };
}

/* ---------- pickup orders ---------- */

function orderLines(items: ParsedItem[], lang: Lang): { text: string; total: number } {
  let total = 0;
  const text = items
    .map((entry) => {
      const item = findItem(entry.id)!;
      total += item.price * entry.qty;
      return `- ${entry.qty}x **${item.name}** ${rupiah(item.price * entry.qty, lang)}`;
    })
    .join("\n");
  return { text, total };
}

function orderFlow(flow: Extract<Flow, { kind: "pesanan" }>, lang: Lang, now: LocalNow): Answer {
  const id = lang === "id";
  if (!flow.items.length) {
    return {
      reply: id ? "Boleh, Kak. Mau pesan apa untuk pickup? Tulis saja, misalnya \"2 es kopi susu dan 1 croissant\"." : "Sure. What would you like for pickup? Just type it, like \"2 es kopi susu and 1 croissant\".",
      cards: [],
      steps: [],
      memo: writeFlow({ ...flow, ask: "item" }),
    };
  }
  const { text, total } = orderLines(flow.items, lang);
  if (!flow.name) {
    return {
      reply: id
        ? `Saya catat ya:\n\n${text}\n\nTotal **${rupiah(total, lang)}**, siap sekitar ${pickup.readyMinutes} menit. Atas nama siapa, Kak?`
        : `Here is what I have:\n\n${text}\n\nTotal **${rupiah(total, lang)}**, ready in about ${pickup.readyMinutes} minutes. What name is it under?`,
      cards: [],
      steps: [],
      memo: writeFlow({ ...flow, ask: "nama" }),
    };
  }
  const placed = placeOrder({ name: flow.name, items: flow.items }, now);
  if (!placed.ok) {
    const day = hours[now.dow]!;
    const reply =
      placed.problem === "kitchen_closed"
        ? id
          ? `Maaf Kak, dapur sudah tutup jam ${formatTime(placed.kitchenCloses!, lang)}. Minuman dan pastry masih bisa dipesan sampai tutup.`
          : `Sorry, the kitchen closed at ${formatTime(placed.kitchenCloses!, lang)}. Drinks and pastry are still available until closing.`
        : placed.problem === "closed"
          ? id
            ? `Maaf Kak, pickup hanya bisa di jam buka hari ini: ${formatTime(day.open, lang)} sampai ${formatTime(day.close, lang)}.`
            : `Sorry, pickup is only available during today's opening hours: ${formatTime(day.open, lang)} to ${formatTime(day.close, lang)}.`
          : id
            ? "Maaf, pesanannya belum bisa dibuat. Boleh tulis ulang pesanannya?"
            : "Sorry, I could not create that order. Could you write it again?";
    return { reply, cards: [], steps: [] };
  }
  const o = placed.order;
  return {
    reply: id
      ? `Pesanan masuk, Kak ${o.name}. Kodenya **${o.code}**, bisa diambil jam **${formatTime(o.pickupTime, lang)}**. Bayar di kasir saat ambil ya.`
      : `Order received, ${o.name}. Your code is **${o.code}**, ready for pickup at **${formatTime(o.pickupTime, lang)}**. Pay at the counter when you collect it.`,
    cards: [{ type: "order", order: o }],
    steps: ["order"],
    memo: `[catatan sistem: pesanan ${o.code} DIBUAT: ${o.name}, ${o.lines.map((line) => `${line.qty}x ${line.id}`).join(", ")}, total ${o.total}, ambil ${o.pickupTime}]`,
  };
}

/* ---------- recommendations ---------- */

type Taste = { want: Tag[]; avoid: Tag[]; categories: Category[]; label: { id: string; en: string } };

function readTaste(n: string): Taste | undefined {
  const want: Tag[] = [];
  const avoid: Tag[] = [];
  const cats: Category[] = [];
  const labels: { id: string; en: string }[] = [];
  const add = (tag: Tag, label: { id: string; en: string }) => {
    if (!want.includes(tag)) want.push(tag);
    labels.push(label);
  };

  const noCoffee = /\b(non ?kopi|non ?coffee|bukan kopi|selain kopi|tanpa kopi|tanpa kafein|bebas kafein|caffeine free|decaf|no coffee|not coffee|without coffee|(ga|gak|nggak|ngga|enggak|tidak|tdk|don t|do not|doesn t|can t|cannot) (bisa )?(minum|suka|drink|like|have) (kopi|coffee)|anak|kids?|child(ren)?|bumil|hamil|pregnant)\b/.test(n);
  const notBitter = /\b((ga|gak|nggak|ngga|enggak|tidak|tdk|jangan|kurang|not|less|isn t|without being) (terlalu |too |suka |begitu |yang |so |very )?(pahit|bitter|strong|kuat|asam)|pemula|baru (mulai|belajar)|first time|beginner|ringan|light|mild|creamy)\b/.test(n);

  if (noCoffee) {
    cats.push("non-kopi");
    labels.push({ id: "tanpa kopi", en: "without coffee" });
    if (/\b(tanpa kafein|bebas kafein|caffeine free|decaf|anak|kids?|child(ren)?|bumil|hamil|pregnant)\b/.test(n)) add("tanpa-kafein", { id: "tanpa kafein", en: "caffeine-free" });
  }
  if (notBitter) add("tidak-pahit", { id: "tidak pahit", en: "not bitter" });
  else if (/\b(strong|kuat|pahit|bold|nendang|melek|begadang|ngantuk|sleepy|wake me|kopi hitam|black)\b/.test(n)) add("strong", { id: "strong", en: "strong" });
  if (/\b(manis|sweet)\b/.test(n)) add("manis", { id: "manis", en: "sweet" });
  if (/\b(vegan|plant based|nabati)\b/.test(n)) add("vegan", { id: "vegan", en: "vegan" });
  else if (/\b(vegetarian|vege)\b/.test(n)) labels.push({ id: "vegetarian", en: "vegetarian" });
  if (/\b((ga|gak|nggak|tidak|not|no|non|jangan) (terlalu |too )?(pedas|pedes|spicy))\b/.test(n)) avoid.push("pedas");
  else if (/\b(pedas|pedes|spicy)\b/.test(n)) add("pedas", { id: "pedas", en: "spicy" });
  if (/\b(dingin|iced|ice|es|segar|seger|refreshing|fresh|haus|gerah)\b/.test(n) && !/\b(cuaca|udara|weather|hujan|rain\w*)\b/.test(n)) add("segar", { id: "segar", en: "refreshing" });
  if (/\b(hangat|anget|hot|hujan|rain\w*|masuk angin)\b/.test(n)) add("panas", { id: "hangat", en: "warm" });
  if (/\b(sharing|berbagi|rame rame|ramai ramai|bareng|nongkrong|to share)\b/.test(n)) add("berbagi", { id: "buat berbagi", en: "to share" });

  if (/\b(makan|makanan|lapar|laper|hungry|food|lunch|dinner|sarapan|breakfast|berat|kenyang|meal|eat)\b/.test(n)) cats.push("makanan");
  if (/\b(camilan|cemilan|snack|snacks|ngemil|nyemil|gorengan)\b/.test(n)) cats.push("camilan");
  if (/\b(dessert|kue|cake|pastry|roti|pencuci mulut|something sweet to eat)\b/.test(n)) cats.push("pastry");
  if (/\b(manual brew|v60|filter|single origin|pour over)\b/.test(n)) cats.push("manual-brew");
  if (!cats.length && /\b(kopi|coffee|ngopi)\b/.test(n) && !noCoffee) cats.push("kopi", "manual-brew");
  if (/\b(minum|minuman|drink|drinks)\b/.test(n) && !cats.length) cats.push("kopi", "non-kopi", "manual-brew");

  const vegetarian = /\b(vegetarian|vege)\b/.test(n);
  if (!want.length && !avoid.length && !cats.length && !vegetarian) return undefined;
  const label = { id: labels.map((entry) => entry.id).join(", "), en: labels.map((entry) => entry.en).join(", ") };
  if (vegetarian) return { want: [], avoid, categories: cats, label };
  return { want, avoid, categories: cats, label };
}

const ALLERGEN_WORDS: [Allergen, RegExp][] = [
  ["kacang", /\b(kacang|nuts?|peanuts?|walnuts?)\b/],
  ["susu", /\b(susu|dairy|milk|laktosa|lactose|keju|cheese)\b/],
  ["gluten", /\b(gluten|gandum|wheat|terigu)\b/],
  ["telur", /\b(telur|eggs?)\b/],
  ["ikan", /\b(ikan|fish|seafood|udang|shrimp|terasi)\b/],
];

/** Ingredients the guest says they cannot have: "alergi kacang", "dairy free", "tanpa gluten". */
export function avoidedAllergens(n: string): Allergen[] {
  if (!/\b(alergi|alergen|allerg\w*|intoleran\w*|tanpa|bebas|free|without|no|nggak bisa|gak bisa|tidak bisa|can t (have|eat))\b/.test(n)) return [];
  return ALLERGEN_WORDS.filter(([, pattern]) => pattern.test(n)).map(([allergen]) => allergen);
}

function recommend(taste: Taste | undefined, n: string, lang: Lang): Answer {
  const id = lang === "id";
  const vegetarian = /\b(vegetarian|vege)\b/.test(n);
  let pool = menu.filter((item) => !taste || !taste.categories.length || taste.categories.includes(item.category));
  if (vegetarian) pool = pool.filter((item) => item.tags.includes("vegetarian") || item.tags.includes("vegan"));
  if (taste) pool = pool.filter((item) => !taste.avoid.some((tag) => item.tags.includes(tag)));
  const allergens = avoidedAllergens(n);
  pool = pool.filter((item) => !allergens.some((allergen) => item.allergens.includes(allergen)));
  // "Anything vegan?" or "something spicy" with no category usually means food.
  const foodFirst = Boolean(taste && !taste.categories.length && (vegetarian || taste.want.includes("vegan") || taste.want.includes("pedas")));
  const score = (item: MenuItem) =>
    (taste ? taste.want.filter((tag) => item.tags.includes(tag)).length * 3 : 0) +
    (item.tags.includes("signature") ? 2 : 0) +
    (foodFirst && ["makanan", "camilan", "pastry"].includes(item.category) ? 2.5 : 0);
  let picks = [...pool].sort((a, b) => score(b) - score(a));
  if (taste?.want.length) {
    const strict = picks.filter((item) => taste.want.every((tag) => item.tags.includes(tag)));
    const loose = picks.filter((item) => taste.want.some((tag) => item.tags.includes(tag)));
    picks = strict.length ? strict : loose.length ? loose : picks;
  }
  picks = picks.slice(0, 3);
  if (!picks.length) {
    return { reply: id ? "Belum ada menu yang pas dengan itu, Kak. Mau saya tunjukkan menu andalan kami?" : "Nothing on the menu matches that exactly. Shall I show you our signatures instead?", cards: [], steps: [] };
  }
  const names = picks.map((item) => `**${item.name}**`);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} ${id ? "atau" : "or"} ${names[names.length - 1]}` : names[0]!;
  const lead = taste?.label.id
    ? id
      ? `Kalau cari yang ${taste.label.id}, coba ${list}.`
      : `For something ${taste.label.en}, try ${list}.`
    : id
      ? `Yang paling sering dipesan di sini: ${list}.`
      : `The most ordered here: ${list}.`;
  const tail = id ? "Mau saya pesankan untuk pickup, atau reservasi meja sekalian?" : "Shall I put one in for pickup, or book you a table?";
  if (allergens.length) {
    const without = allergens.map((allergen) => allergenLabels[allergen][lang]).join(id ? " dan " : " or ");
    const safe = id
      ? `Yang dibuat tanpa ${without}: ${list}. Dapur mengolah semua bahan itu, jadi jejak silang tetap mungkin.`
      : `Made without ${without}: ${list}. The kitchen handles all of these ingredients, so traces are possible.`;
    return { reply: safe, cards: [{ type: "menu", items: picks.map((item) => item.id) }], steps: ["menu"] };
  }
  return { reply: `${lead} ${tail}`, cards: [{ type: "menu", items: picks.map((item) => item.id) }], steps: ["menu"] };
}

/* ---------- plain answers ---------- */

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function hoursAnswer(lang: Lang, now: LocalNow): string {
  const id = lang === "id";
  const status = openStatus(now, KITCHEN_CLOSES_BEFORE_MIN);
  const today = hours[now.dow]!;
  const state = status.open
    ? id
      ? `Sekarang kami **buka** sampai jam **${formatTime(today.close, lang)}**.`
      : `We are **open** now until **${formatTime(today.close, lang)}**.`
    : now.minutes < toMinutes(today.open)
      ? id
        ? `Sekarang masih tutup, buka hari ini jam **${formatTime(today.open, lang)}**.`
        : `We are closed right now and open today at **${formatTime(today.open, lang)}**.`
      : id
        ? `Hari ini sudah tutup, buka lagi besok jam **${formatTime(hours[(now.dow + 1) % 7]!.open, lang)}**.`
        : `We have closed for today and open again tomorrow at **${formatTime(hours[(now.dow + 1) % 7]!.open, lang)}**.`;
  const d = dayNames[lang];
  const range = (dow: number) => `${formatTime(hours[dow]!.open, lang)} ${id ? "sampai" : "to"} ${formatTime(hours[dow]!.close, lang)}`;
  const table = id
    ? `- ${d[1]} sampai ${d[4]}: ${range(1)}\n- ${d[5]} dan ${d[6]}: ${range(5)}\n- ${d[0]}: ${range(0)}`
    : `- ${d[1]} to ${d[4]}: ${range(1)}\n- ${d[5]} and ${d[6]}: ${range(5)}\n- ${d[0]}: ${range(0)}`;
  const kitchen = id ? `Dapur menerima pesanan makanan terakhir ${KITCHEN_CLOSES_BEFORE_MIN / 60} jam sebelum tutup.` : `The kitchen takes its last food order ${KITCHEN_CLOSES_BEFORE_MIN / 60} hour before closing.`;
  return `${state}\n\n${table}\n\n${kitchen}`;
}

function menuAnswer(n: string, lang: Lang): Answer {
  const id = lang === "id";
  const wanted: Category | undefined = /\b(manual|v60|filter|single origin)\b/.test(n)
    ? "manual-brew"
    : /\b(non ?kopi|non ?coffee|teh|tea|cokelat|coklat|chocolate|matcha)\b/.test(n)
      ? "non-kopi"
      : /\b(makanan|makan|food|mains?|nasi|rice|berat)\b/.test(n)
        ? "makanan"
        : /\b(camilan|cemilan|snacks?)\b/.test(n)
          ? "camilan"
          : /\b(pastry|dessert|kue|cake|roti)\b/.test(n)
            ? "pastry"
            : /\b(kopi|coffee|minuman|drinks?)\b/.test(n)
              ? "kopi"
              : undefined;
  if (wanted) {
    const items = menu.filter((item) => item.category === wanted);
    const label = categories.find((category) => category.id === wanted)!.label[lang];
    const lines = items.map((item) => `- **${item.name}** ${rupiah(item.price, lang)}`).join("\n");
    return { reply: id ? `Menu ${label} kami:\n\n${lines}\n\nMau tahu lebih detail soal salah satunya?` : `Our ${label} menu:\n\n${lines}\n\nWant to know more about any of these?`, cards: [], steps: ["menu"] };
  }
  const lines = categories
    .map((category) => {
      const prices = menu.filter((item) => item.category === category.id).map((item) => item.price);
      return `- **${category.label[lang]}**: ${prices.length} ${id ? "pilihan" : "choices"}, ${rupiah(Math.min(...prices), lang)} ${id ? "sampai" : "to"} ${rupiah(Math.max(...prices), lang)}`;
    })
    .join("\n");
  const signatures = menu.filter((item) => item.tags.includes("signature")).slice(0, 4);
  return {
    reply: id ? `Menu ${cafe.short} ada ${menu.length} pilihan:\n\n${lines}\n\nIni andalan kami. Sebut saja kategorinya kalau mau lihat daftar lengkap.` : `${cafe.short} has ${menu.length} items on the menu:\n\n${lines}\n\nThese are our signatures. Name a category to see the full list.`,
    cards: [{ type: "menu", items: signatures.map((item) => item.id) }],
    steps: ["menu"],
  };
}

const FACT_KEYWORDS: [string, RegExp][] = [
  ["halal", /\b(halal|babi|pork|alkohol|alcohol)\b/],
  ["promo", /\b(promo|promosi|diskon|discount|offers?|deals?|happy hour|voucher)\b/],
  ["antar", /\b(delivery|deliver|antar|diantar|kirim|gofood|grabfood|shopeefood|ojol|ojek)\b/],
  ["acara", /\b(acara|events?|ulang tahun|ultah|birthday|rombongan|sewa|arisan|bukber|gathering|wedding|lamaran)\b/],
  ["parkir", /\b(parkir|parking|park)\b/],
  ["bayar", /\b(bayar|pembayaran|qris|kartu|cash|tunai|debit|kredit|credit|gopay|ovo|dana|payment|pay|card|pajak|tax|service charge)\b/],
  ["fasilitas", /\b(mushola|musala|sholat|salat|prayer|toilet|wc|kursi bayi|high chair|pet|pets|anjing|kucing|hewan|dog|cat|kursi roda|wheelchair|fasilitas|facilities)\b/],
  ["wifi", /\b(wifi|wi fi|internet|stopkontak|colokan|wfc|nugas|laptop|outlets?|kerja|work|working|study|belajar)\b/],
  ["biji", /\b(biji|beans?|roast|roasting|sangrai|house blend|kopi bubuk|giling)\b/],
];

function areasAnswer(lang: Lang): string {
  const lines = areas.map((area) => `- **${area.name}** (${area.seats} ${lang === "id" ? "kursi" : "seats"}): ${area.note[lang]}`).join("\n");
  return lang === "id" ? `Ada tiga area di ${cafe.short}:\n\n${lines}\n\nMau saya reservasikan?` : `${cafe.short} has three areas:\n\n${lines}\n\nShall I book one for you?`;
}

function itemAnswer(items: ParsedItem[], n: string, lang: Lang): Answer {
  const id = lang === "id";
  const found = items.map((entry) => findItem(entry.id)!).slice(0, 4);
  const first = found[0]!;
  const allergy = /\b(alergi|alergen|allerg\w*|mengandung|contain\w*|bahan|ingredients?)\b/.test(n);
  if (allergy) {
    const lines = found
      .map((item) => {
        const list = item.allergens.length ? item.allergens.map((allergen) => (id ? allergen : { susu: "dairy", kacang: "nuts", gluten: "gluten", telur: "egg", ikan: "fish" }[allergen])).join(", ") : id ? "tidak ada alergen umum" : "no common allergens";
        return `- **${item.name}**: ${id ? "mengandung" : "contains"} ${list}`;
      })
      .join("\n");
    return { reply: `${lines}\n\n${id ? "Dapur kami mengolah semua bahan itu, jadi jejak silang tetap mungkin." : "Our kitchen handles all of these ingredients, so traces are possible."}`, cards: [{ type: "menu", items: found.map((item) => item.id) }], steps: ["menu"] };
  }
  const reply =
    found.length === 1
      ? id
        ? `**${first.name}** harganya **${rupiah(first.price, lang)}**. ${first.desc.id} Mau dipesan untuk pickup?`
        : `**${first.name}** is **${rupiah(first.price, lang)}**. ${first.desc.en} Would you like it for pickup?`
      : id
        ? "Ini detailnya, Kak. Mau dipesan untuk pickup?"
        : "Here are the details. Would you like them for pickup?";
  return { reply, cards: [{ type: "menu", items: found.map((item) => item.id) }], steps: ["menu"] };
}

/* ---------- the router ---------- */

const RESERVE = /\b(reserv\w*|booking|book|booked|rsvp|pesan (meja|tempat|kursi)|cek (meja|tempat)|meja (untuk|buat|kosong)|ada (meja|tempat)|(a|any) tables?|table for|tempat (untuk|buat) \d|sewa ruang)\b/;
const ORDER = /\b(pesan|pesen|memesan|order|ordering|pickup|pick up|take ?away|takeaway|bungkus|dibungkus|beli|to go|i d like|i would like|can i (get|have)|minta|mau ambil)\b/;
const CANCEL = /\b(batal|batalkan|cancel|nggak jadi|ga jadi|gak jadi|tidak jadi|never mind|nevermind)\b/;

export function quickReply(history: ChatTurn[], uiLang: Lang, now: LocalNow = localNow()): Answer {
  const last = [...history].reverse().find((turn) => turn.role === "user");
  const raw = (last?.content ?? "").replace(/\[catatan sistem[^\]]*\]?/gi, " ").trim();
  const n = normalize(raw);
  const lang = detectLang(raw) ?? uiLang;
  const id = lang === "id";
  const plain = (reply: string, memo?: string): Answer => ({ reply, cards: [], steps: [], ...(memo ? { memo } : {}) });
  if (!n) return plain(id ? "Ada yang bisa saya bantu, Kak?" : "How can I help?");

  const flow = readFlow(history);
  const { date, rest } = parseDate(n, now);
  const time = parseTime(rest);
  const party = parseParty(rest, flow?.kind === "reservasi" && flow.ask === "orang");
  const area = parseArea(n);
  const items = parseItems(n);
  const name = parseName(raw, flow?.ask === "nama");
  const contact = parseContact(raw);

  if (flow && CANCEL.test(n)) return plain(id ? "Baik, saya batalkan. Ada lagi yang bisa dibantu?" : "No problem, cancelled. Anything else I can help with?");

  const wantsTable = RESERVE.test(n);
  const hasSlot = Boolean(date || time || party || area);

  // A reservation in progress, or a new one.
  if (wantsTable || (flow?.kind === "reservasi" && (hasSlot || name || contact))) {
    const base: Extract<Flow, { kind: "reservasi" }> = flow?.kind === "reservasi" ? flow : { kind: "reservasi" };
    return reservationFlow(
      {
        ...base,
        ...(date ? { date } : {}),
        ...(time ? { time } : {}),
        ...(party ? { party } : {}),
        ...(area ? { area } : {}),
        ...(name ? { name } : {}),
        ...(contact ? { contact } : {}),
        ask: undefined,
      },
      lang,
      now,
    );
  }

  // A pickup order in progress, or a new one.
  const wantsOrder = ORDER.test(n) && !/\b(bisa|can i|boleh|gimana|how).*(pesan|order).*(antar|delivery)\b/.test(n);
  if ((wantsOrder && items.length) || (flow?.kind === "pesanan" && (items.length || name)) || (wantsOrder && /\b(pickup|pick up|take ?away|takeaway|bungkus|to go)\b/.test(n))) {
    const base: Extract<Flow, { kind: "pesanan" }> = flow?.kind === "pesanan" ? flow : { kind: "pesanan", items: [] };
    const merged = [...base.items];
    for (const entry of items) {
      const existing = merged.find((item) => item.id === entry.id);
      if (existing) existing.qty = Math.min(10, existing.qty + entry.qty);
      else merged.push(entry);
    }
    return orderFlow({ kind: "pesanan", items: merged, ...(name || base.name ? { name: name ?? base.name } : {}) }, lang, now);
  }

  // Everything below answers a question. An unfinished reservation or order stays on hold.
  const keep = flow ? writeFlow(flow) : undefined;
  const answer = (reply: string): Answer => plain(reply, keep);

  if (/\b(buka|tutup|jam (buka|operasional|tutup|kerja)|open|opening|close|closes|closed|closing|hours|sampai jam berapa|last order)\b/.test(n)) return answer(hoursAnswer(lang, now));
  if (/\b(alamat|lokasi|di ?mana|dimana|where|address|maps?|arah|daerah mana|located|location|directions?)\b/.test(n)) {
    return answer(id ? `Kami di **${cafe.address}**. ${cafe.landmark.id} Parkir gratis untuk 6 mobil dan sekitar 30 motor.` : `We are at **${cafe.address}**. ${cafe.landmark.en} Free parking for 6 cars and about 30 motorbikes.`);
  }
  if (/\b(area|indoor|outdoor|teras|smoking|merokok|rokok|kapasitas|kursi|tempat duduk|seating|ruang kala|private|privat|vip|meeting|rapat)\b/.test(n) && !items.length) return answer(areasAnswer(lang));
  for (const [factId, pattern] of FACT_KEYWORDS) {
    if (pattern.test(n)) return answer(facts.find((fact) => fact.id === factId)!.text[lang]);
  }

  if (items.length) return { ...itemAnswer(items, n, lang), ...(keep ? { memo: keep } : {}) };

  const taste = readTaste(n);
  const asksAdvice = /\b(rekomen\w*|saran\w*|suggest\w*|recommend\w*|favorit|favourite|favorite|best ?seller|paling (enak|laris|laku|favorit)|andalan|signature|enaknya apa|apa yang enak|yang enak apa|bingung|what s good|what is good|should i (get|try|order)|cocok|popular|populer)\b/.test(n);
  const avoided = avoidedAllergens(n);
  if (avoided.length && !asksAdvice && !taste) {
    const safe = menu.filter((item) => !avoided.some((allergen) => item.allergens.includes(allergen)) && ["makanan", "camilan", "pastry"].includes(item.category)).slice(0, 4);
    const names = avoided.map((allergen) => allergenLabels[allergen][lang]).join(id ? " dan " : " or ");
    return {
      reply: id
        ? `Ini pilihan makanan tanpa ${names} di menu kami. Dapur mengolah semua bahan itu, jadi jejak silang tetap mungkin.`
        : `These dishes are made without ${names}. The kitchen handles all of these ingredients, so traces are possible.`,
      cards: [{ type: "menu", items: safe.map((item) => item.id) }],
      steps: ["menu"],
    };
  }
  if (/\b(alergi|alergen|allerg\w*)\b/.test(n) && !asksAdvice && !taste) {
    return answer(id ? "Boleh sebut alerginya, Kak? Misalnya kacang, susu, gluten, telur atau ikan. Nanti saya carikan menu yang aman." : "Which allergy is it? For example nuts, dairy, gluten, egg or fish. I will find the dishes without it.");
  }
  if (asksAdvice || taste) {
    if (/\b(menu|daftar|list)\b/.test(n) && !asksAdvice && taste && !taste.want.length && !taste.avoid.length) return menuAnswer(n, lang);
    return recommend(taste, n, lang);
  }
  if (/\b(menu|daftar|harga|price|prices|pricelist|ada apa (aja|saja)|jual apa|what do you (have|serve|sell))\b/.test(n)) return menuAnswer(n, lang);

  if (wantsOrder) return orderFlow({ kind: "pesanan", items: [] }, lang, now);
  if (/\b(ubah|ganti|reschedule|pindah|change|move)\b.*\b(reservasi|booking|reservation|jadwal|pesanan|order)\b/.test(n) || CANCEL.test(n)) {
    return answer(id ? "Bisa, Kak. Sebutkan kode reservasi atau pesanannya (misalnya TK-AB12) dan perubahan yang diinginkan, nanti tim kami yang proses." : "Of course. Tell me the reservation or order code (for example TK-AB12) and what should change, and the team will take care of it.");
  }
  if (/\b(demo|konsep|concept|adfa|fiktif|fictional|beneran ada|kafe asli|real cafe|siapa yang (buat|bikin)|who (made|built))\b/.test(n)) {
    return answer(id ? `${cafe.name} adalah kafe fiktif, dan asisten ini proyek konsep dari studio ADFA STONES. Reservasi dan pesanan di sini hanya simulasi, tidak ada yang ditagih.` : `${cafe.name} is a fictional cafe, and this assistant is a concept project by the studio ADFA STONES. Reservations and orders here are simulated and nothing is charged.`);
  }
  if (/\b(bot|robot|ai|manusia|human|orang (asli|beneran)|siapa (kamu|ini)|who are you|are you real|kamu siapa)\b/.test(n)) {
    return answer(id ? `Saya ${cafe.assistant}, asisten AI ${cafe.name}. Saya bisa jawab soal menu dan jam buka, bantu reservasi meja, dan catat pesanan pickup. Kalau perlu, staf kami bisa ambil alih.` : `I am ${cafe.assistant}, the AI assistant of ${cafe.name}. I can answer questions about the menu and hours, book tables and take pickup orders. Staff can take over whenever needed.`);
  }
  if (/\b(komplain|complain\w*|kecewa|disappointed|staf|staff|manager|manajer|pemilik|owner|customer service|cs|telepon|telpon|nomor|phone|whatsapp|wa|kontak|contact|call)\b/.test(n)) {
    return answer(id ? "Bisa saya teruskan ke tim, Kak. Tulis nama, nomor WhatsApp, dan keperluannya, nanti dihubungi di jam buka." : "I can pass this to the team. Send your name, a WhatsApp number and what it is about, and they will get back to you during opening hours.");
  }
  if (/\b(makasih|terima kasih|trims|thanks|thank you|thx|tq|nuhun)\b/.test(n)) return answer(id ? `Sama-sama, Kak! Sampai ketemu di ${cafe.short}.` : `You are welcome! See you at ${cafe.short}.`);
  if (/^(hai|hay|halo|hallo|helo|hello|hi|hey|pagi|siang|sore|malam|selamat|assalamualaikum|permisi|punten|p|test|tes)\b/.test(n) && n.split(" ").length <= 5) {
    return answer(id ? `Halo, Kak! Saya ${cafe.assistant} dari ${cafe.name}. Mau tanya menu, cek jam buka, reservasi meja, atau pesan untuk pickup?` : `Hello! I am ${cafe.assistant} from ${cafe.name}. Would you like menu tips, opening hours, a table, or a pickup order?`);
  }
  if (/^(ya|iya|yes|ok|oke|okay|boleh|mau|sip|yup|sure)\b/.test(n) && n.split(" ").length <= 3) {
    return answer(id ? "Siap, Kak. Mau reservasi meja atau pesan untuk pickup? Tulis saja detailnya." : "Great. Would you like a table or a pickup order? Just tell me the details.");
  }
  if (flow) return { ...(flow.kind === "reservasi" ? reservationFlow({ ...flow, ask: undefined }, lang, now) : orderFlow(flow, lang, now)) };

  return plain(
    id
      ? `Maaf Kak, yang itu belum bisa saya jawab. Saya bisa bantu soal menu dan rekomendasi, jam buka, lokasi, reservasi meja, dan pesanan pickup di ${cafe.short}.`
      : `Sorry, I cannot help with that one. I can help with the menu and recommendations, opening hours, location, table reservations and pickup orders at ${cafe.short}.`,
  );
}
