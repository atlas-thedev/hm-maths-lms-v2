"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { initials } from "@/lib/utils";
import { useT } from "@/i18n/client";

export type Chat = {
  conversation: { id: string; name: string; contact: string; category: string; status: "open" | "closed"; updatedAt: string };
  hasMore: boolean;
  messages: { id: string; sender: "visitor" | "staff"; staffId: string | null; name: string; body: string; createdAt: string; avatar: string | null }[];
  agents: { id: string; name: string; avatar: string | null }[];
};
export async function request<T>(url: string, data?: object): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...(data ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) } : {}) });
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json();
}
export function Face({ name, src, size = "normal", themed = false }: { name: string; src: string | null; size?: "normal" | "small"; themed?: boolean }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  const classes = size === "small" ? "h-8 w-8 text-[10px]" : "h-10 w-10 text-xs";
  return src && !broken
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={src} alt="" onError={() => setBroken(true)} className={`${classes} shrink-0 rounded-full object-cover ${themed ? "ring-1 ring-border" : "ring-2 ring-background shadow-sm"}`} />
    : <span aria-hidden className={`${classes} grid shrink-0 place-items-center rounded-full font-bold ${themed ? "bg-brand-500/15 text-primary ring-1 ring-brand-500/20" : "bg-primary/10 text-primary ring-1 ring-primary/20"}`}>{initials(name)}</span>;
}

/** Allow only http(s) URLs or single-slash internal paths like /dashboard/store. */
function safeHref(raw: string): string | null {
  const url = raw.trim();
  if (/^https?:\/\/\S+$/i.test(url)) return url;
  if (/^\/(?!\/)\S*$/.test(url)) return url;
  return null;
}

const TOKEN_RE = /\[([^\]\n]{1,80})\]\(([^)\s]+)\)|(https?:\/\/[^\s<>"']+)/g;

/**
 * Renders chat text with:
 * - Clickable buttons from `[Button Label](https://...)` or `[Button Label](/dashboard/...)`
 * - Auto-linked raw `https://...` / `http://...` URLs
 */
export function MessageContent({ body, mine }: { body: string; mine: boolean }) {
  const buttons: { label: string; href: string; external: boolean }[] = [];
  const textParts: React.ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;

  for (const match of body.matchAll(TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      textParts.push(<Fragment key={key++}>{body.slice(lastIndex, idx)}</Fragment>);
    }
    const [, btnLabel, btnUrl, rawUrl] = match;
    if (btnLabel && btnUrl) {
      const href = safeHref(btnUrl);
      if (href) {
        buttons.push({ label: btnLabel.trim(), href, external: /^https?:\/\//i.test(href) });
      } else {
        textParts.push(<Fragment key={key++}>{match[0]}</Fragment>);
      }
    } else if (rawUrl) {
      const cleaned = rawUrl.replace(/[.,!?;:)]+$/, "");
      const trailing = rawUrl.slice(cleaned.length);
      const href = safeHref(cleaned);
      if (href) {
        textParts.push(
          <a
            key={key++}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline underline-offset-2 break-all ${mine ? "text-white decoration-white/70 hover:decoration-white" : "font-medium text-primary decoration-primary/60 hover:decoration-primary"}`}
          >
            {cleaned}
          </a>
        );
        if (trailing) textParts.push(<Fragment key={key++}>{trailing}</Fragment>);
      } else {
        textParts.push(<Fragment key={key++}>{rawUrl}</Fragment>);
      }
    }
    lastIndex = idx + match[0].length;
  }

  if (lastIndex < body.length) {
    textParts.push(<Fragment key={key++}>{body.slice(lastIndex)}</Fragment>);
  }

  // Trim extra whitespace/newlines left behind when buttons were on separate lines
  const hasVisibleText = textParts.some((node) => {
    if (typeof node === "string") return node.trim().length > 0;
    if (node && typeof node === "object" && "props" in node) {
      const ch = (node as { props?: { children?: unknown } }).props?.children;
      return typeof ch === "string" ? ch.trim().length > 0 : Boolean(ch);
    }
    return false;
  });

  return (
    <div className="space-y-2">
      {hasVisibleText && <p className="whitespace-pre-wrap break-words">{textParts}</p>}
      {buttons.length > 0 && (
        <div className="flex flex-col gap-1.5 pt-0.5">
          {buttons.map((b, i) => (
            <a
              key={i}
              href={b.href}
              {...(b.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className={`inline-flex items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition active:scale-[0.98] ${
                mine
                  ? "bg-white/20 text-white ring-1 ring-white/25 hover:bg-white/30"
                  : "bg-brand-500 text-white shadow-sm hover:bg-brand-400"
              }`}
            >
              <span className="truncate">{b.label}</span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

export function ChatMessages({ chat, staffId }: { chat: Chat; staffId?: string }) {
  const t = useT("support");
  const end = useRef<HTMLDivElement>(null);
  const [history, setHistory] = useState(chat.messages);
  const [hasMore, setHasMore] = useState(chat.hasMore);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  // Retain previously loaded messages when the live 200-message window advances.
  useEffect(() => { setHistory((prev) => { const ids = new Set(prev.map((m) => m.id)); const latest = new Map(chat.messages.map((m) => [m.id, m])); return [...prev.map((m) => latest.get(m.id) ?? m), ...chat.messages.filter((m) => !ids.has(m.id))]; }); }, [chat.messages]);
  const last = history.at(-1)?.id;
  useEffect(() => { const scroller = end.current?.parentElement?.parentElement; if (scroller) scroller.scrollTop = scroller.scrollHeight; }, [chat.conversation.id, last]);
  async function earlier() {
    if (!history.length || busy) return;
    setBusy(true); setError(false);
    const before = encodeURIComponent(history[0].id);
    const url = staffId ? `/api/support/admin?id=${encodeURIComponent(chat.conversation.id)}&before=${before}` : `/api/support?before=${before}`;
    try {
      const d = await request<{ older: { messages: Chat["messages"]; hasMore: boolean } | null }>(url);
      if (!d.older) throw new Error("Chat not found");
      setHistory((prev) => { const ids = new Set(prev.map((m) => m.id)); return [...d.older!.messages.filter((m) => !ids.has(m.id)), ...prev]; });
      setHasMore(d.older.hasMore);
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  return <div className="space-y-4" aria-live="polite" aria-relevant="additions text">
    {hasMore && <div className="text-center"><button type="button" onClick={earlier} disabled={busy} className="rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-foreground shadow-sm transition hover:bg-accent disabled:opacity-50">{busy ? t("loading") : t("earlier")}</button>{error && <p role="alert" className="mt-2 text-xs text-destructive">{t("error")}</p>}</div>}
    {history.map((m) => {
      const mine = staffId ? m.sender === "staff" && m.staffId === staffId : m.sender === "visitor";
      return <div key={m.id} data-testid="support-message" className={`flex items-end gap-2 ${mine ? "justify-end" : "justify-start"}`}>
        {!mine && m.sender === "staff" && <span data-testid="support-message-avatar" className="mb-5 shrink-0"><Face name={m.name} src={m.avatar} size="small" themed /></span>}
        <div className={`min-w-0 max-w-[82%] ${mine ? "text-right" : "text-left"}`}>
          <p className="mb-1 truncate px-1 text-[11px] font-semibold text-muted-foreground">{mine ? t("you") : m.name}</p>
          <div data-testid="support-message-bubble" className={`rounded-2xl px-4 py-2.5 text-left text-sm leading-relaxed shadow-sm ${mine ? "rounded-br-sm bg-brand-500 font-medium text-white" : "rounded-bl-sm border border-border/70 bg-card text-card-foreground"}`}>
            <MessageContent body={m.body} mine={mine} />
          </div>
          <time dateTime={m.createdAt} className="mt-1 block px-1 text-[10px] text-muted-foreground/80">{new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
        </div>
      </div>;
    })}<div ref={end} />
  </div>;
}
