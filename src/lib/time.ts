import { cafe, hours } from "../data/cafe.ts";
import type { Lang } from "./types.ts";

/** The cafe's clock. All dates and times in this app are cafe-local (WIB) strings. */
export type LocalNow = { date: string; time: string; minutes: number; dow: number };

const pad = (value: number) => String(value).padStart(2, "0");

export function localNow(now: Date = new Date()): LocalNow {
  const shifted = new Date(now.getTime() + cafe.utcOffsetHours * 3_600_000);
  const minutes = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  return {
    date: `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`,
    time: fromMinutes(minutes),
    minutes,
    dow: shifted.getUTCDay(),
  };
}

export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function isTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h! * 60 + m!;
}

export function fromMinutes(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export function addDays(date: string, days: number): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function dayOfWeek(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export const dayNames: Record<Lang, string[]> = {
  id: ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};

export const monthNames: Record<Lang, string[]> = {
  id: ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
};

/** "Sabtu, 20 Desember" or "Saturday, 20 December". */
export function formatDate(date: string, lang: Lang, short = false): string {
  const [, month, day] = date.split("-").map(Number);
  const dayName = dayNames[lang][dayOfWeek(date)]!;
  const monthName = monthNames[lang][month! - 1]!;
  return short ? `${dayName.slice(0, 3)}, ${day} ${monthName.slice(0, 3)}` : `${dayName}, ${day} ${monthName}`;
}

/** "19.30" in Indonesian, "7:30 pm" in English. */
export function formatTime(time: string, lang: Lang): string {
  if (lang === "id") return time.replace(":", ".");
  const total = toMinutes(time);
  const h = Math.floor(total / 60);
  const m = total % 60;
  const suffix = h >= 12 ? "pm" : "am";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${hour} ${suffix}` : `${hour}:${pad(m)} ${suffix}`;
}

/** Today, tomorrow, or the formatted date. */
export function relativeDate(date: string, today: string, lang: Lang): string {
  const diff = daysBetween(today, date);
  if (diff === 0) return lang === "id" ? `hari ini (${formatDate(date, lang)})` : `today (${formatDate(date, lang)})`;
  if (diff === 1) return lang === "id" ? `besok (${formatDate(date, lang)})` : `tomorrow (${formatDate(date, lang)})`;
  return formatDate(date, lang);
}

export type OpenStatus = { open: boolean; opensAt: string; closesAt: string; kitchenOpen: boolean };

export function hoursFor(date: string): { open: string; close: string } {
  return hours[dayOfWeek(date)]!;
}

export function openStatus(now: LocalNow, kitchenClosesBeforeMin: number): OpenStatus {
  const today = hours[now.dow]!;
  const open = now.minutes >= toMinutes(today.open) && now.minutes < toMinutes(today.close);
  return {
    open,
    opensAt: today.open,
    closesAt: today.close,
    kitchenOpen: open && now.minutes < toMinutes(today.close) - kitchenClosesBeforeMin,
  };
}
