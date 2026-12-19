import type { Lang } from "./types.ts";

/** "Rp 26.000" in Indonesian, "Rp 26,000" in English. */
export function rupiah(amount: number, lang: Lang = "id"): string {
  const digits = String(Math.round(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, lang === "id" ? "." : ",");
  return `Rp ${digits}`;
}

/** "26k": the short form used on small menu cards. */
export function rupiahShort(amount: number): string {
  return `${Math.round(amount / 1000)}k`;
}
