"use client";

import { useState } from "react";
import { areas, cafe, hours, KITCHEN_CLOSES_BEFORE_MIN } from "@/data/cafe";
import { categories, menu } from "@/data/menu";
import type { Category } from "@/data/menu";
import { rupiahShort } from "@/lib/format";
import { dayNames, formatTime, openStatus } from "@/lib/time";
import type { LocalNow } from "@/lib/time";
import type { Lang } from "@/lib/types";
import type { UiText } from "@/lib/ui";
import { IconChair, IconClock, IconPin, Mark } from "./icons";

export function statusText(now: LocalNow, lang: Lang, t: UiText): { open: boolean; text: string } {
  const status = openStatus(now, KITCHEN_CLOSES_BEFORE_MIN);
  if (status.open) return { open: true, text: t.openNow(formatTime(status.closesAt, lang)) };
  const [openHour, openMinute] = status.opensAt.split(":").map(Number);
  if (now.minutes < openHour! * 60 + openMinute!) return { open: false, text: t.closedOpens(formatTime(status.opensAt, lang)) };
  return { open: false, text: t.closedTomorrow(formatTime(hours[(now.dow + 1) % 7]!.open, lang)) };
}

export function CafePanel({ lang, t, now, onAsk }: { lang: Lang; t: UiText; now: LocalNow | null; onAsk: (text: string) => void }) {
  const [category, setCategory] = useState<Category>("kopi");
  const status = now ? statusText(now, lang, t) : null;
  const d = dayNames[lang];
  const groups = [
    { label: `${d[1]} ${t.to} ${d[4]}`, days: [1, 2, 3, 4] },
    { label: `${d[5]} ${t.and} ${d[6]}`, days: [5, 6] },
    { label: d[0]!, days: [0] },
  ].map((group) => ({ ...group, today: now ? group.days.includes(now.dow) : false }));
  return (
    <div className="cafe">
      <header className="cafe-head">
        <Mark size={52} />
        <div>
          <h1>{cafe.name}</h1>
          <p>{cafe.tagline[lang]}</p>
        </div>
      </header>

      <p className={status?.open ? "status is-open" : "status"} aria-live="polite">
        <i aria-hidden="true" />
        {status ? status.text : "\u00a0"}
      </p>

      <section className="info menu-browser">
        <h2>{t.menuTitle}</h2>
        <p className="dim">{t.menuHint}</p>
        <div className="cat-row" role="tablist" aria-label={t.menuTitle}>
          {categories.map((entry) => (
            <button key={entry.id} type="button" role="tab" aria-selected={category === entry.id} className="cat" onClick={() => setCategory(entry.id)}>
              {entry.label[lang]}
            </button>
          ))}
        </div>
        <ul className="menu-list">
          {menu
            .filter((item) => item.category === category)
            .map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => onAsk(t.askAbout(item.name))}>
                  <span>{item.name}</span>
                  <span className="dots" aria-hidden="true" />
                  <span className="price">{rupiahShort(item.price)}</span>
                </button>
              </li>
            ))}
        </ul>
      </section>

      <section className="info">
        <h2>
          <IconPin />
          {t.addressTitle}
        </h2>
        <p>{cafe.address}</p>
        <p className="dim">{cafe.landmark[lang]}</p>
      </section>

      <section className="info">
        <h2>
          <IconClock />
          {t.hoursTitle}
        </h2>
        <ul className="hours">
          {groups.map((group) => (
            <li key={group.label} className={group.today ? "is-today" : undefined}>
              <span>
                {group.label}
                {group.today ? <em>{t.today}</em> : null}
              </span>
              <span>
                {formatTime(hours[group.days[0]!]!.open, lang)} – {formatTime(hours[group.days[0]!]!.close, lang)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="info">
        <h2>
          <IconChair />
          {t.areasTitle}
        </h2>
        <ul className="areas">
          {areas.map((area) => (
            <li key={area.id}>
              <b>{area.name}</b>
              <span>
                {area.seats} {t.seats}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <p className="fine">{t.footer}</p>
    </div>
  );
}
