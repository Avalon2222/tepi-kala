import type { AreaId } from "../data/cafe.ts";
import { menu } from "../data/menu.ts";
import { addDays, fromMinutes } from "./time.ts";
import type { LocalNow } from "./time.ts";
import type { Lang } from "./types.ts";

/**
 * Reads the details a guest types in everyday Indonesian or English: how many people,
 * which day, what time, which menu items. Used by the quick-answer mode, which has
 * no language model to lean on.
 */

/** Lowercase, no accents, punctuation turned into spaces (":" and "." between digits are kept for times). */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’'`]/g, " ")
    .replace(/(\d)[.:](\d{2})\b/g, "$1:$2")
    .replace(/[^a-z0-9:/\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const EN_WORDS = new Set("the is are do does you what when where can i have please for tonight tomorrow table how much open any with and your my would like want need get there this that we us our of to at on in it".split(" "));
const ID_WORDS = new Set("apa ada yang dan buat untuk jam berapa dong kak ya nggak gak ga bisa mau saya aku buka besok malam orang meja pesan dimana kapan di ke aja lagi minta dong nih sih atas nama hari ini tutup harga boleh sama tolong mana gimana bagaimana tidak itu".split(" "));

export function detectLang(text: string): Lang | undefined {
  let en = 0;
  let id = 0;
  for (const word of normalize(text).split(" ")) {
    if (EN_WORDS.has(word)) en++;
    if (ID_WORDS.has(word)) id++;
  }
  if (en === id) return undefined;
  return en > id ? "en" : "id";
}

/* ---------- numbers ---------- */

const NUMBER_WORDS: Record<string, number> = {
  se: 1, satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10, sebelas: 11,
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
const NUMBER_PATTERN = `\\d{1,2}|${Object.keys(NUMBER_WORDS).join("|")}|dua belas`;

function toNumber(word: string): number {
  if (/^\d+$/.test(word)) return Number(word);
  if (word === "dua belas") return 12;
  return NUMBER_WORDS[word] ?? NaN;
}

/* ---------- party size ---------- */

const GROUP_WORDS: Record<string, number> = { sendiri: 1, sendirian: 1, alone: 1, berdua: 2, bertiga: 3, berempat: 4, berlima: 5, berenam: 6, bertujuh: 7, berdelapan: 8 };

export function parseParty(n: string, askedFor = false): number | undefined {
  const withUnit = n.match(new RegExp(`\\b(${NUMBER_PATTERN})\\s*(?:orang|org|pax|people|persons?|guests?|tamu|kursi|seats?|of us|adults?|dewasa)\\b`));
  if (withUnit) return toNumber(withUnit[1]!);
  for (const [word, count] of Object.entries(GROUP_WORDS)) if (new RegExp(`\\b${word}\\b`).test(n)) return count;
  if (/\bjust me\b|\bfor one\b/.test(n)) return 1;
  const tableFor = n.match(new RegExp(`\\b(?:table (?:for|of)|meja (?:untuk|buat)|party of|for a party of)\\s*(${NUMBER_PATTERN})\\b`));
  if (tableFor) return toNumber(tableFor[1]!);
  const forN = n.match(new RegExp(`\\b(?:untuk|buat|for)\\s*(${NUMBER_PATTERN})\\b(?!\\s*(?::|jam|pm|am|menit|hari|minggu|des|dec|jan|feb|mar|apr|mei|may|jun|jul|agu|aug|sep|okt|oct|nov|/))`));
  if (forN && !/^(se|a|an)$/.test(forN[1]!)) return toNumber(forN[1]!);
  if (askedFor) {
    const bare = n.match(new RegExp(`^(?:kami |kita |we are |cuma |hanya |just )?(${NUMBER_PATTERN})(?: aja| saja| only)?$`));
    if (bare) return toNumber(bare[1]!);
  }
  return undefined;
}

/* ---------- dates ---------- */

const WEEKDAYS: [RegExp, number][] = [
  [/\b(senin|monday|mon)\b/, 1],
  [/\b(selasa|tuesday|tue|tues)\b/, 2],
  [/\b(rabu|wednesday|wed)\b/, 3],
  [/\b(kamis|thursday|thu|thurs)\b/, 4],
  [/\b(jumat|jum at|friday|fri)\b/, 5],
  [/\b(sabtu|saturday|sat|malam minggu)\b/, 6],
  [/\b(hari minggu|ahad|sunday|sun)\b/, 0],
];

const MONTH_KEYS = ["jan", "feb", "mar", "apr", "mei|may", "jun", "jul", "agu|aug|ags", "sep", "okt|oct", "nov", "des|dec"];

function fromDayMonth(day: number, month: number, now: LocalNow): string | undefined {
  if (day < 1 || day > 31 || month < 1 || month > 12) return undefined;
  const year = Number(now.date.slice(0, 4));
  const make = (y: number) => `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const candidate = make(year);
  const valid = (value: string) => new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  if (!valid(candidate)) return undefined;
  return candidate < now.date ? make(year + 1) : candidate;
}

/** Returns the date and the text with the date words removed, so "20 des" is not read as a time. */
export function parseDate(n: string, now: LocalNow): { date?: string; rest: string } {
  let rest = n;
  const take = (pattern: RegExp) => {
    const match = rest.match(pattern);
    if (match) rest = rest.replace(pattern, " ");
    return match;
  };

  for (let index = 0; index < 12; index++) {
    const key = MONTH_KEYS[index]!;
    const dayFirst = take(new RegExp(`\\b(\\d{1,2})\\s*(?:${key})[a-z]*\\b`));
    if (dayFirst) return { date: fromDayMonth(Number(dayFirst[1]), index + 1, now), rest };
    const monthFirst = take(new RegExp(`\\b(?:${key})[a-z]*\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)`));
    if (monthFirst) return { date: fromDayMonth(Number(monthFirst[1]), index + 1, now), rest };
  }
  const iso = take(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return { date: `${iso[1]}-${iso[2]}-${iso[3]}`, rest };
  const slash = take(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (slash) return { date: fromDayMonth(Number(slash[1]), Number(slash[2]), now), rest };
  const dayOnly = take(/\b(?:tanggal|tgl)\s*(\d{1,2})\b/);
  if (dayOnly) {
    const day = Number(dayOnly[1]);
    const month = Number(now.date.slice(5, 7));
    const thisMonth = fromDayMonth(day, month, { ...now, date: `${now.date.slice(0, 8)}01` });
    if (thisMonth && thisMonth >= now.date) return { date: thisMonth, rest };
    return { date: fromDayMonth(day, month === 12 ? 1 : month + 1, now), rest };
  }

  if (take(/\b(lusa|day after tomorrow)\b/)) return { date: addDays(now.date, 2), rest };
  if (take(/\b(besok|bsk|esok|tomorrow|tmrw)\b/)) return { date: addDays(now.date, 1), rest };
  // The words that also carry a time of day (malam, siang…) stay in the text for parseTime.
  if (/\b(hari ini|today|tonight|malam ini|nanti malam|ntar malam|siang ini|sore ini|pagi ini|nanti (siang|sore)|this (evening|afternoon|morning)|sekarang|now)\b/.test(rest)) {
    rest = rest.replace(/\b(hari ini|today|sekarang|now)\b/, " ");
    return { date: now.date, rest };
  }

  if (!/\b(minggu (depan|ini)|(next|this) week)\b/.test(rest)) {
    for (const [pattern, dow] of WEEKDAYS) {
      const match = rest.match(pattern);
      if (!match) continue;
      const next = /\b(depan|next)\b/.test(rest);
      let diff = (dow - now.dow + 7) % 7;
      if (diff === 0 && next) diff = 7;
      // "malam minggu" keeps its "malam" so the time is read as evening.
      rest = rest.replace(pattern, match[1] === "malam minggu" ? " malam " : " ").replace(/\b(depan|next|hari)\b/, " ");
      return { date: addDays(now.date, diff), rest };
    }
    if (/\bminggu\b/.test(rest) && !/\bse?minggu\b.*\b(lagi|sekali)\b/.test(rest)) {
      rest = rest.replace(/\bminggu\b/, " ");
      return { date: addDays(now.date, (7 - now.dow) % 7), rest };
    }
  }
  return { rest };
}

/* ---------- times ---------- */

type Period = "am" | "noon" | "afternoon" | "pm" | undefined;

function period(n: string): Period {
  if (/\b(am|pagi|morning|breakfast|sarapan)\b/.test(n)) return "am";
  if (/\b(siang|noon|lunch|midday)\b/.test(n)) return "noon";
  if (/\b(sore|afternoon)\b/.test(n)) return "afternoon";
  if (/\b(pm|malam|mlm|night|tonight|evening|dinner)\b/.test(n)) return "pm";
  return undefined;
}

function to24(hour: number, when: Period): number {
  if (hour > 12) return hour;
  if (when === "am") return hour === 12 ? 0 : hour;
  if (when === "noon") return hour >= 10 ? hour : hour + 12;
  if (when === "afternoon" || when === "pm") return hour === 12 ? 12 : hour + 12;
  // No hint: the cafe opens at 8, so 1 to 7 can only mean the afternoon or evening.
  return hour >= 8 ? hour : hour + 12;
}

export function parseTime(n: string): string | undefined {
  const when = period(n);
  const clock = n.match(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/);
  if (clock) {
    const hour = Number(clock[1]);
    const minute = Number(clock[2]);
    if (hour > 23 || minute > 59) return undefined;
    return fromMinutes(to24(hour, (clock[3] as Period) ?? when) * 60 + minute);
  }
  const half = n.match(/\b(?:jam |pukul )?setengah\s*(\d{1,2})\b/);
  if (half) {
    const hour = Number(half[1]);
    if (hour < 1 || hour > 12) return undefined;
    return fromMinutes(to24(hour, when) * 60 - 30);
  }
  const halfPast = n.match(/\bhalf past\s*(\d{1,2})\b/);
  if (halfPast) return fromMinutes(to24(Number(halfPast[1]), when) * 60 + 30);
  const suffixed = n.match(/\b(\d{1,2})\s*(am|pm)\b/);
  if (suffixed) {
    const hour = Number(suffixed[1]);
    if (hour < 1 || hour > 12) return undefined;
    return fromMinutes(to24(hour, suffixed[2] as Period) * 60);
  }
  const named = n.match(/\b(?:jam|jm|pukul|pkl|at|around|sekitar)\s*(\d{1,2})\b(?!\s*(?:orang|org|pax|people))/);
  if (named) {
    const hour = Number(named[1]);
    if (hour > 23) return undefined;
    return fromMinutes(to24(hour, when) * 60);
  }
  return undefined;
}

/* ---------- areas and names ---------- */

export function parseArea(n: string): AreaId | undefined {
  if (/\b(ruang kala|private|privat|vip|meeting room|ruang(an)? (rapat|meeting|privat|tertutup))\b/.test(n)) return "ruang-kala";
  if (/\b(teras|terrace|outdoor|out door|luar|smoking|merokok|taman|garden)\b/.test(n)) return "teras";
  if (/\b(indoor|in door|dalam|ac|non smoking|inside)\b/.test(n)) return "indoor";
  return undefined;
}

const NOT_A_NAME = /\b(reserv\w*|booking|book|meja|table|pesan|order|jam|orang|pax|besok|hari|malam|siang|sore|pagi|ya|iya|yes|ok|oke|okay|tidak|nggak|no|batal|cancel|menu|harga|berapa|apa|what|when|where|how|please|tolong|makasih|thanks|indoor|teras|kopi|coffee)\b/;

function titleCase(text: string): string {
  return text.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

/** `raw` is the guest's own spelling; `askedFor` means the previous question was "what name?". */
export function parseName(raw: string, askedFor = false): string | undefined {
  const text = raw.replace(/\s+/g, " ").trim();
  const explicit = text.match(/(?:\batas nama|\ba\.n\.?|\ba\/n|\bnama\s*(?:saya|aku|ku|nya)?\s*(?:adalah|:)?|\bunder(?: the name)?(?: of)?|\b(?:my )?name(?: is|:|'s)?)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'.-]*(?:\s+[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'.-]*){0,2})/i);
  if (explicit) {
    const kept: string[] = [];
    for (const word of explicit[1]!.split(" ")) {
      if (NOT_A_NAME.test(word.toLowerCase()) || /^(dan|and|untuk|buat|for|ya|dong|kak|mau|ingin|want|di|at|on)$/i.test(word)) break;
      kept.push(word);
    }
    if (kept.length) return titleCase(kept.join(" ").toLowerCase()).slice(0, 40);
  }
  if (askedFor) {
    const plain = text.replace(/^(nama(nya)?|name|saya|aku|i am|i'm|this is|it's|ini)\s*:?\s+/i, "").replace(/[.,!]+$/g, "").replace(/\s+(ya|aja|saja|kak|dong|please|thanks)$/i, "");
    const words = plain.split(" ");
    if (words.length <= 3 && /^[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ' .-]+$/.test(plain) && !NOT_A_NAME.test(plain.toLowerCase())) return titleCase(plain.toLowerCase()).slice(0, 40);
  }
  return undefined;
}

export function parseContact(raw: string): string | undefined {
  const match = raw.match(/(?:\+?62|0)8[\d\s-]{7,14}\d/);
  return match ? match[0].replace(/[\s-]/g, "") : undefined;
}

/* ---------- menu items ---------- */

export type ParsedItem = { id: string; qty: number };

const ALIASES: { alias: string; id: string }[] = menu
  .flatMap((item) => [item.name, ...(item.aliases ?? [])].map((alias) => ({ alias: normalize(alias), id: item.id })))
  .sort((a, b) => b.alias.length - a.alias.length);

const UNITS = "x|gelas|cup|cups|cangkir|porsi|buah|biji|pcs|piring|potong|slice|slices|bungkus|pieces?";

/** Finds menu items and their quantities. Longer names win, so "kopi susu pandan" is not read as "kopi susu". */
export function parseItems(n: string): ParsedItem[] {
  let rest = ` ${n} `;
  const found: (ParsedItem & { at: number })[] = [];
  const after = NUMBER_PATTERN.split("|").filter((word) => !/^(se|a|an)$/.test(word)).join("|");
  for (const { alias, id } of ALIASES) {
    const name = alias.replace(/[-/]/g, "\\$&");
    // "2 americano" first; only when no number comes before the name is one after it read ("americano 2").
    const patterns = [new RegExp(`\\b(${NUMBER_PATTERN})\\s*(?:${UNITS})?\\s+${name}\\b`), new RegExp(`\\b${name}\\b(?:\\s*(?:x\\s*)?(${after})\\b(?!:)(?:\\s*(?:${UNITS})\\b)?)?`)];
    for (let guard = 0; guard < 4; guard++) {
      const match = rest.match(patterns[0]!) ?? rest.match(patterns[1]!);
      if (!match) break;
      const amount = match[1] ? (/^(se|a|an)$/.test(match[1]) ? 1 : toNumber(match[1])) : 1;
      const qty = Math.max(1, Math.min(10, Number.isFinite(amount) ? amount : 1));
      const existing = found.find((entry) => entry.id === id);
      if (existing) existing.qty = Math.min(10, existing.qty + qty);
      else found.push({ id, qty, at: match.index ?? 0 });
      // Blank the match out, keeping the length, so positions stay comparable and nothing is read twice.
      rest = rest.slice(0, match.index) + "|".padEnd(match[0].length, " ") + rest.slice((match.index ?? 0) + match[0].length);
    }
  }
  return found.sort((a, b) => a.at - b.at).map(({ id, qty }) => ({ id, qty }));
}
