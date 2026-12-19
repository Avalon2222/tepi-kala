"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { cafe } from "@/data/cafe";
import { localNow } from "@/lib/time";
import type { LocalNow } from "@/lib/time";
import type { Card, ChatReply, Lang, Step } from "@/lib/types";
import { STUDIO_URL, UI } from "@/lib/ui";
import { CafePanel, statusText } from "./CafePanel";
import { CardList, Steps } from "./Cards";
import { Inbox } from "./Inbox";
import type { InboxEntry } from "./Inbox";
import { IconArrowUp, IconChat, IconCup, IconInbox, IconReset, IconSend, Mark } from "./icons";
import { Markdown } from "./Markdown";

type Message = { id: string; role: "user" | "assistant"; content: string; cards?: Card[]; steps?: Step[]; memo?: string; error?: boolean };
type View = "chat" | "cafe" | "inbox";
type Mode = "idle" | "ai" | "quick";

const STORAGE_KEY = "tepi-kala:v1";
const MAX_SENT = 14;
const MAX_KEPT = 60;

let counter = 0;
const newId = () => `${Date.now().toString(36)}-${(counter++).toString(36)}`;

export function Demo() {
  const [lang, setLang] = useState<Lang>("id");
  const [messages, setMessages] = useState<Message[]>([]);
  const [inbox, setInbox] = useState<InboxEntry[]>([]);
  const [view, setView] = useState<View>("chat");
  const [unseen, setUnseen] = useState(0);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<Mode>("idle");
  const [draft, setDraft] = useState("");
  const [now, setNow] = useState<LocalNow | null>(null);
  const [clock, setClock] = useState(0);
  const [ready, setReady] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const viewRef = useRef<View>("chat");
  const t = UI[lang];

  // Restore the visitor's own conversation. It never leaves this browser except as chat history.
  useEffect(() => {
    try {
      const fromUrl = new URLSearchParams(window.location.search).get("lang");
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null") as { lang?: Lang; messages?: Message[]; inbox?: InboxEntry[] } | null;
      if (fromUrl === "en" || fromUrl === "id") setLang(fromUrl);
      else if (saved?.lang === "en" || saved?.lang === "id") setLang(saved.lang);
      if (Array.isArray(saved?.messages)) setMessages(saved.messages.slice(-MAX_KEPT));
      if (Array.isArray(saved?.inbox)) setInbox(saved.inbox.slice(0, 30));
    } catch {
      /* a broken or blocked store just means a fresh start */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ lang, messages: messages.slice(-MAX_KEPT), inbox }));
    } catch {
      /* storage may be unavailable */
    }
  }, [ready, lang, messages, inbox]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    const tick = () => {
      setNow(localNow());
      setClock(Date.now());
    };
    tick();
    const timer = window.setInterval(tick, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    viewRef.current = view;
    if (view === "inbox") setUnseen(0);
  }, [view]);

  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollTo({ top: node.scrollHeight, behavior: messages.length > 1 ? "smooth" : "auto" });
  }, [messages, busy]);

  const send = useCallback(
    async (text: string) => {
      const content = text.trim().slice(0, 500);
      if (!content || busy) return;
      const next: Message[] = [...messages, { id: newId(), role: "user", content }];
      setMessages(next);
      setDraft("");
      setBusy(true);
      setView("chat");
      const history = next
        .filter((message) => !message.error)
        .slice(-MAX_SENT)
        .map((message) => ({ role: message.role, content: message.role === "assistant" && message.memo ? `${message.content}\n${message.memo}` : message.content }));
      try {
        const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang, messages: history }) });
        if (response.status === 429) throw new Error("busy");
        if (!response.ok) throw new Error("offline");
        const data = (await response.json()) as ChatReply;
        if (typeof data.reply !== "string" || !data.reply) throw new Error("offline");
        const cards = Array.isArray(data.cards) ? data.cards : [];
        setMode(data.mode === "ai" ? "ai" : "quick");
        setMessages((current) => [...current, { id: newId(), role: "assistant", content: data.reply, cards, steps: Array.isArray(data.steps) ? data.steps : [], ...(data.memo ? { memo: data.memo } : {}) }]);
        const arrived: InboxEntry[] = [];
        for (const card of cards) {
          if (card.type === "reservation") arrived.push({ kind: "reservation", ticket: card.ticket, at: Date.now() });
          if (card.type === "order") arrived.push({ kind: "order", order: card.order, at: Date.now() });
        }
        if (arrived.length) {
          setInbox((current) => {
            const codes = new Set(current.map((entry) => (entry.kind === "reservation" ? entry.ticket.code : entry.order.code)));
            const fresh = arrived.filter((entry) => !codes.has(entry.kind === "reservation" ? entry.ticket.code : entry.order.code));
            return [...fresh, ...current].slice(0, 30);
          });
          if (viewRef.current !== "inbox") setUnseen((count) => count + arrived.length);
        }
      } catch (error) {
        const reason = (error as Error).message === "busy" ? "busy" : "offline";
        setMessages((current) => [...current, { id: newId(), role: "assistant", content: UI[lang][reason], error: true }]);
      } finally {
        setBusy(false);
        if (window.matchMedia("(min-width: 1180px)").matches) input.current?.focus();
      }
    },
    [busy, lang, messages],
  );

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send(draft);
  };

  const reset = () => {
    setMessages([]);
    setInbox([]);
    setUnseen(0);
    setMode("idle");
    setDraft("");
    input.current?.focus();
  };

  const status = useMemo(() => (now ? statusText(now, lang, t) : null), [now, lang, t]);
  const started = messages.length > 0;

  return (
    <div className="app" data-view={view}>
      <div className="banner">
        <p>
          <b>{t.banner}</b>
          <span>{t.bannerText}</span>
          <a href={`${STUDIO_URL}${lang === "id" ? "/id" : ""}/services/ai-chatbots`} target="_blank" rel="noopener">
            {t.bannerCta}
            <IconArrowUp width={13} height={13} />
          </a>
        </p>
        <div className="lang" role="group" aria-label="Language">
          <button type="button" aria-pressed={lang === "id"} onClick={() => setLang("id")}>
            ID
          </button>
          <button type="button" aria-pressed={lang === "en"} onClick={() => setLang("en")}>
            EN
          </button>
        </div>
      </div>

      <nav className="tabs" aria-label="Sections">
        <button type="button" aria-pressed={view === "chat"} onClick={() => setView("chat")}>
          <IconChat />
          {t.tabsShort.chat}
        </button>
        <button type="button" aria-pressed={view === "cafe"} onClick={() => setView("cafe")}>
          <IconCup />
          {t.tabsShort.cafe}
        </button>
        <button type="button" aria-pressed={view === "inbox"} onClick={() => setView("inbox")}>
          <IconInbox />
          {t.tabsShort.inbox}
          {unseen > 0 ? <span className="badge">{unseen}</span> : null}
        </button>
      </nav>

      <main className="stage">
        <aside className="panel panel-cafe" aria-label={t.tabs.cafe}>
          <CafePanel lang={lang} t={t} now={now} onAsk={(text) => void send(text)} />
        </aside>

        <section className="panel panel-chat" aria-label={t.tabs.chat}>
          <header className="chat-head">
            <span className="avatar">
              <Mark size={40} />
              <i aria-hidden="true" />
            </span>
            <div className="chat-who">
              <b>{cafe.assistant}</b>
              <span>
                {t.assistantRole} · {t.modes[mode]}
              </span>
            </div>
            {status ? <span className={status.open ? "pill is-open" : "pill"}>{status.text}</span> : null}
            <button type="button" className="icon-btn" onClick={reset} aria-label={t.reset} title={t.reset} disabled={!started || busy}>
              <IconReset />
            </button>
          </header>

          <div className="chat-scroll" ref={scroller}>
            <div className="chat-log" role="log" aria-live="polite">
              <div className="msg msg-bot">
                <div className="bubble">
                  <Markdown text={t.greeting} />
                </div>
              </div>

              {messages.map((message, index) => (
                <div key={message.id} className={message.role === "user" ? "msg msg-user" : message.error ? "msg msg-bot is-error" : "msg msg-bot"}>
                  <div className="bubble">{message.role === "user" ? <p>{message.content}</p> : <Markdown text={message.content} />}</div>
                  {message.cards?.length ? <CardList cards={message.cards} lang={lang} t={t} onSend={(text) => void send(text)} disabled={busy || index !== messages.length - 1} /> : null}
                  {message.steps?.length ? <Steps steps={message.steps} t={t} /> : null}
                </div>
              ))}

              {busy ? (
                <div className="msg msg-bot">
                  <div className="bubble typing" role="status" aria-label={t.typing}>
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
              ) : null}

              {!started ? (
                <div className="suggestions">
                  {t.suggestions.map((suggestion) => (
                    <button key={suggestion} type="button" onClick={() => void send(suggestion)}>
                      {suggestion}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          <form className="composer" onSubmit={onSubmit}>
            <label className="sr" htmlFor="message">
              {t.placeholder}
            </label>
            <input id="message" ref={input} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={t.placeholder} maxLength={500} autoComplete="off" enterKeyHint="send" />
            <button type="submit" disabled={busy || !draft.trim()} aria-label={t.send}>
              <IconSend />
            </button>
          </form>
          <p className="composer-note">{t.note}</p>
        </section>

        <aside className="panel panel-inbox" aria-label={t.tabs.inbox}>
          <Inbox entries={inbox} lang={lang} t={t} clock={clock} />
        </aside>
      </main>
    </div>
  );
}
