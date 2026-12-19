"use client";

import { useState } from "react";
import { cafe } from "@/data/cafe";
import { rupiah } from "@/lib/format";
import { formatDate, formatTime } from "@/lib/time";
import type { Lang, Order, Reservation } from "@/lib/types";
import type { UiText } from "@/lib/ui";
import { areaName, OrderReceipt, ReservationTicket } from "./Cards";
import { IconCopy, IconInbox, IconWhatsApp } from "./icons";

export type InboxEntry = { at: number } & ({ kind: "reservation"; ticket: Reservation } | { kind: "order"; order: Order });

/** The message the owner would get on WhatsApp for one entry. */
export function ownerMessage(entry: InboxEntry, lang: Lang, t: UiText): string {
  if (entry.kind === "reservation") {
    const r = entry.ticket;
    return [
      `*${t.inbox.waReservation}* · ${cafe.name}`,
      `${t.ticket.code}: ${r.code}`,
      `${t.ticket.name}: ${r.name}`,
      `${t.ticket.date}: ${formatDate(r.date, lang)}`,
      `${t.ticket.time}: ${formatTime(r.time, lang)}`,
      `${t.ticket.party}: ${r.party} ${t.ticket.people}`,
      `${t.ticket.area}: ${areaName(r.area)}`,
      ...(r.contact ? [`${t.ticket.contact}: ${r.contact}`] : []),
      ...(r.note ? [`${t.ticket.note}: ${r.note}`] : []),
    ].join("\n");
  }
  const o = entry.order;
  return [
    `*${t.inbox.waOrder}* · ${cafe.name}`,
    `${t.ticket.code}: ${o.code}`,
    `${t.ticket.name}: ${o.name}`,
    `${t.ticket.pickup}: ${formatTime(o.pickupTime, lang)}`,
    ...o.lines.map((line) => `- ${line.qty}x ${line.name}${line.note ? ` (${line.note})` : ""}`),
    `${t.ticket.total}: ${rupiah(o.total, lang)}`,
  ].join("\n");
}

function age(at: number, now: number, t: UiText): string {
  const minutes = Math.floor((now - at) / 60_000);
  return minutes < 1 ? t.inbox.justNow : t.inbox.minutesAgo(minutes);
}

export function Inbox({ entries, lang, t, clock }: { entries: InboxEntry[]; lang: Lang; t: UiText; clock: number }) {
  const [copied, setCopied] = useState<string | null>(null);
  const bookings = entries.filter((entry) => entry.kind === "reservation").length;
  const orders = entries.filter((entry) => entry.kind === "order");
  const revenue = orders.reduce((sum, entry) => sum + (entry.kind === "order" ? entry.order.total : 0), 0);

  const copy = async (code: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(code);
      window.setTimeout(() => setCopied((current) => (current === code ? null : current)), 1800);
    } catch {
      setCopied(null);
    }
  };

  return (
    <div className="inbox">
      <header className="inbox-head">
        <h2>
          <IconInbox />
          {t.inbox.title}
        </h2>
        <p>{t.inbox.sub}</p>
      </header>

      <dl className="stats">
        <div>
          <dt>{t.inbox.statsBookings}</dt>
          <dd>{bookings}</dd>
        </div>
        <div>
          <dt>{t.inbox.statsOrders}</dt>
          <dd>{orders.length}</dd>
        </div>
        <div>
          <dt>{t.inbox.statsRevenue}</dt>
          <dd>{rupiah(revenue, lang)}</dd>
        </div>
      </dl>

      {entries.length === 0 ? (
        <div className="empty">
          <IconInbox width={28} height={28} />
          <b>{t.inbox.empty}</b>
          <p>{t.inbox.emptyHint}</p>
        </div>
      ) : (
        <ul className="entries" aria-live="polite">
          {entries.map((entry) => {
            const code = entry.kind === "reservation" ? entry.ticket.code : entry.order.code;
            const message = ownerMessage(entry, lang, t);
            return (
              <li key={code} className="entry">
                <p className="entry-age">{age(entry.at, clock, t)}</p>
                {entry.kind === "reservation" ? <ReservationTicket ticket={entry.ticket} lang={lang} t={t} compact /> : <OrderReceipt order={entry.order} lang={lang} t={t} compact />}
                <div className="entry-actions">
                  <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
                    <IconWhatsApp width={15} height={15} />
                    {t.inbox.forward}
                  </a>
                  <button type="button" onClick={() => copy(code, message)}>
                    <IconCopy width={15} height={15} />
                    {copied === code ? t.inbox.copied : t.inbox.copy}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="fine">{t.inbox.real}</p>
    </div>
  );
}
