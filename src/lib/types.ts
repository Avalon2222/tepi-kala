import type { AreaId } from "../data/cafe.ts";

export type Lang = "id" | "en";

export type Reservation = {
  code: string;
  name: string;
  /** YYYY-MM-DD, cafe local time. */
  date: string;
  /** HH:MM, cafe local time. */
  time: string;
  party: number;
  area: AreaId;
  contact?: string;
  note?: string;
};

export type OrderLine = { id: string; name: string; qty: number; price: number; note?: string };

export type Order = {
  code: string;
  name: string;
  date: string;
  pickupTime: string;
  lines: OrderLine[];
  total: number;
};

export type SlotOption = { date: string; time: string; area: AreaId };

/** Something the chat shows besides text. Cards are built on the server from checked data. */
export type Card =
  | { type: "menu"; items: string[] }
  | { type: "slots"; party: number; options: SlotOption[] }
  | { type: "reservation"; ticket: Reservation }
  | { type: "order"; order: Order };

/** What the assistant did to answer, shown as small ticks under the reply. */
export type Step = "menu" | "tables" | "booking" | "order";

export type ChatTurn = { role: "user" | "assistant"; content: string };

export type ChatReply = {
  reply: string;
  cards: Card[];
  steps: Step[];
  /** A short internal record of what happened, sent back with the history on the next turn. */
  memo?: string;
  mode: "ai" | "quick";
};
