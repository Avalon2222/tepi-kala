import { areas } from "@/data/cafe";
import { findItem, tagLabels } from "@/data/menu";
import type { Tag } from "@/data/menu";
import { rupiah } from "@/lib/format";
import { formatDate, formatTime } from "@/lib/time";
import type { Card, Lang, Order, Reservation, Step } from "@/lib/types";
import type { UiText } from "@/lib/ui";
import { IconCheck, IconInbox } from "./icons";

export const areaName = (id: string) => areas.find((area) => area.id === id)?.name ?? id;

const SHOWN_TAGS: Tag[] = ["signature", "vegan", "tidak-pahit", "strong", "tanpa-kafein", "pedas", "segar", "berbagi"];

function MenuCards({ ids, lang, t, onSend, disabled }: { ids: string[]; lang: Lang; t: UiText; onSend: (text: string) => void; disabled: boolean }) {
  const items = ids.map((id) => findItem(id)).filter((item) => item !== undefined);
  if (!items.length) return null;
  return (
    <ul className="menu-cards">
      {items.map((item) => (
        <li key={item.id} className="menu-card">
          <div className="menu-card-top">
            <h4>{item.name}</h4>
            <span className="price">{rupiah(item.price, lang)}</span>
          </div>
          <p>{item.desc[lang]}</p>
          <div className="menu-card-foot">
            <ul className="tags">
              {SHOWN_TAGS.filter((tag) => item.tags.includes(tag))
                .slice(0, 2)
                .map((tag) => (
                  <li key={tag} className={tag === "signature" ? "tag tag-accent" : "tag"}>
                    {tagLabels[tag][lang]}
                  </li>
                ))}
            </ul>
            <button type="button" className="mini-btn" disabled={disabled} onClick={() => onSend(t.orderOne(item.name))}>
              {t.order}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Slots({ card, lang, t, onSend, disabled }: { card: Extract<Card, { type: "slots" }>; lang: Lang; t: UiText; onSend: (text: string) => void; disabled: boolean }) {
  return (
    <div className="slots">
      <p className="slots-label">
        {t.slotsFor(card.party)} · {formatDate(card.options[0]!.date, lang)}
      </p>
      <div className="slots-row">
        {card.options.map((option) => (
          <button key={`${option.time}-${option.area}`} type="button" className="slot" disabled={disabled} onClick={() => onSend(t.slotPick(formatTime(option.time, lang), areaName(option.area)))}>
            <b>{formatTime(option.time, lang)}</b>
            <span>{areaName(option.area)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ReservationTicket({ ticket, lang, t, compact = false }: { ticket: Reservation; lang: Lang; t: UiText; compact?: boolean }) {
  return (
    <div className={compact ? "ticket ticket-compact" : "ticket"}>
      <div className="ticket-head">
        <span className="ticket-kind">{t.ticket.reservation}</span>
        <span className="ticket-code">{ticket.code}</span>
      </div>
      <dl className="ticket-grid">
        <div>
          <dt>{t.ticket.name}</dt>
          <dd>{ticket.name}</dd>
        </div>
        <div>
          <dt>{t.ticket.party}</dt>
          <dd>
            {ticket.party} {t.ticket.people}
          </dd>
        </div>
        <div>
          <dt>{t.ticket.date}</dt>
          <dd>{formatDate(ticket.date, lang)}</dd>
        </div>
        <div>
          <dt>{t.ticket.time}</dt>
          <dd>{formatTime(ticket.time, lang)}</dd>
        </div>
        <div>
          <dt>{t.ticket.area}</dt>
          <dd>{areaName(ticket.area)}</dd>
        </div>
        {ticket.contact ? (
          <div>
            <dt>{t.ticket.contact}</dt>
            <dd>{ticket.contact}</dd>
          </div>
        ) : null}
        {ticket.note ? (
          <div className="wide">
            <dt>{t.ticket.note}</dt>
            <dd>{ticket.note}</dd>
          </div>
        ) : null}
      </dl>
      {compact ? null : <p className="ticket-foot">{t.ticket.hold}</p>}
    </div>
  );
}

export function OrderReceipt({ order, lang, t, compact = false }: { order: Order; lang: Lang; t: UiText; compact?: boolean }) {
  return (
    <div className={compact ? "ticket ticket-compact" : "ticket"}>
      <div className="ticket-head">
        <span className="ticket-kind">{t.ticket.order}</span>
        <span className="ticket-code">{order.code}</span>
      </div>
      <ul className="receipt">
        {order.lines.map((line) => (
          <li key={`${line.id}-${line.note ?? ""}`}>
            <span className="qty">{line.qty}x</span>
            <span className="what">
              {line.name}
              {line.note ? <small>{line.note}</small> : null}
            </span>
            <span className="sum">{rupiah(line.price * line.qty, lang)}</span>
          </li>
        ))}
        <li className="receipt-total">
          <span className="what">{t.ticket.total}</span>
          <span className="sum">{rupiah(order.total, lang)}</span>
        </li>
      </ul>
      <dl className="ticket-grid">
        <div>
          <dt>{t.ticket.name}</dt>
          <dd>{order.name}</dd>
        </div>
        <div>
          <dt>{t.ticket.pickup}</dt>
          <dd>{formatTime(order.pickupTime, lang)}</dd>
        </div>
      </dl>
      {compact ? null : <p className="ticket-foot">{t.ticket.pay}</p>}
    </div>
  );
}

export function CardList({ cards, lang, t, onSend, disabled }: { cards: Card[]; lang: Lang; t: UiText; onSend: (text: string) => void; disabled: boolean }) {
  return (
    <>
      {cards.map((card, index) => {
        if (card.type === "menu") return <MenuCards key={index} ids={card.items} lang={lang} t={t} onSend={onSend} disabled={disabled} />;
        if (card.type === "slots") return card.options.length ? <Slots key={index} card={card} lang={lang} t={t} onSend={onSend} disabled={disabled} /> : null;
        if (card.type === "reservation") {
          return (
            <div key={index} className="ticket-wrap">
              <ReservationTicket ticket={card.ticket} lang={lang} t={t} />
              <p className="saved">
                <IconInbox width={14} height={14} />
                {t.ticket.saved}
              </p>
            </div>
          );
        }
        return (
          <div key={index} className="ticket-wrap">
            <OrderReceipt order={card.order} lang={lang} t={t} />
            <p className="saved">
              <IconInbox width={14} height={14} />
              {t.ticket.saved}
            </p>
          </div>
        );
      })}
    </>
  );
}

export function Steps({ steps, t }: { steps: Step[]; t: UiText }) {
  if (!steps.length) return null;
  return (
    <ul className="steps">
      {steps.map((step) => (
        <li key={step}>
          <IconCheck width={12} height={12} />
          {t.steps[step]}
        </li>
      ))}
    </ul>
  );
}
