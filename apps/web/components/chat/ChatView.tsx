"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { api } from "@/lib/api";
import { useConversations } from "@/lib/conversations";
import { useToast } from "@/lib/toast";
import type { ChatMessage, ChatReply } from "@/lib/types";
import { useAuth } from "@/lib/auth";
import { RefreshIcon, SendIcon } from "../icons";
import { Spinner } from "../ui";
import { AnswerBlock } from "./AnswerBlock";

const SUGGESTIONS = [
  "How many days of paid leave do I get?",
  "How do I request new IT equipment?",
  "What does the FAQ say about remote work?",
];

const idFromPath = (path: string) => {
  const parts = path.split("/").filter(Boolean); // ["chat", id?]
  return parts[1] ?? null;
};

export function ChatView() {
  const pathname = usePathname();
  const { user } = useAuth();
  const toast = useToast();
  const { refresh } = useConversations();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState("");

  // The conversation this view shows (undefined until the first load). A ref,
  // so a reply that arrives after the user moved elsewhere can tell it is stale.
  const currentId = useRef<string | null | undefined>(undefined);
  const skipLoad = useRef<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // Follow the URL: a sidebar click, "new chat", or deleting the open one.
  // After the first answer we change the URL ourselves; skipLoad marks that id
  // so the effect does not reload a conversation we already have on screen.
  // It must not skip on "same id as last time": React (dev) runs effects twice and
  // cancels the first run, so a skipped second run would leave the fetch ignored
  // and the spinner on forever.
  useEffect(() => {
    const id = idFromPath(pathname);
    currentId.current = id;
    if (id && skipLoad.current === id) {
      skipLoad.current = null;
      return;
    }
    skipLoad.current = null;
    setSending(false);
    setMessages([]);
    if (!id) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLoadingHistory(false);
      return;
    }
    let alive = true;
    setLoadingHistory(true);
    api<{ messages: ChatMessage[] }>(`/conversations/${id}`)
      .then((c) => alive && setMessages(c.messages))
      .catch((e) => {
        if (!alive) return;
        toast.error(e instanceof Error ? e.message : "Could not load this conversation");
      })
      .finally(() => alive && setLoadingHistory(false));
    return () => {
      alive = false;
    };
  }, [pathname, toast]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  // Grow the box with its text, up to a limit.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft]);

  const ask = useCallback(
    async (question: string, retryOf?: string) => {
      const sentIn = currentId.current ?? null;
      setSending(true);
      setMessages((list) =>
        retryOf
          ? list.map((m) => (m.id === retryOf ? { ...m, failed: false } : m))
          : [
              ...list,
              {
                id: `tmp-${Date.now()}`,
                role: "USER",
                content: question,
                citations: null,
                createdAt: new Date().toISOString(),
              },
            ],
      );
      try {
        const reply = await api<ChatReply>("/chat", {
          method: "POST",
          json: { question, ...(sentIn ? { conversationId: sentIn } : {}) },
        });
        if ((currentId.current ?? null) !== sentIn) return; // user went elsewhere meanwhile
        if (!sentIn) {
          currentId.current = reply.conversationId;
          skipLoad.current = reply.conversationId;
          window.history.replaceState(null, "", `/chat/${reply.conversationId}`);
        }
        setMessages((list) => [
          ...list,
          {
            id: reply.messageId,
            role: "ASSISTANT",
            content: reply.answer,
            citations: reply.citations,
            createdAt: new Date().toISOString(),
          },
        ]);
        setSending(false);
        void refresh().catch(() => undefined);
      } catch (e) {
        if ((currentId.current ?? null) !== sentIn) return;
        toast.error(e instanceof Error ? e.message : "Could not get an answer");
        setMessages((list) => {
          const lastUser = [...list].reverse().find((m) => m.role === "USER");
          return list.map((m) => (m === lastUser ? { ...m, failed: true } : m));
        });
        setSending(false);
      }
    },
    [refresh, toast],
  );

  function submit() {
    const q = draft.trim();
    if (!q || sending) return;
    setDraft("");
    void ask(q);
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  }

  const empty = messages.length === 0 && !loadingHistory;
  const first = user?.name.split(" ")[0];

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 pb-6 pt-8 sm:px-6">
          {loadingHistory && (
            <div className="flex flex-1 items-center justify-center">
              <Spinner className="h-6 w-6" />
            </div>
          )}

          {empty && (
            <div className="rise m-auto w-full py-10">
              <h1 className="font-display text-4xl font-medium leading-tight tracking-tight sm:text-5xl">
                {first ? `${first}, what` : "What"} do you
                <br />
                <span className="text-accent">need to know?</span>
              </h1>
              <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-ink-2">
                Answers come only from the documents you can open, and every claim links to the
                page it was taken from.
              </p>
              <div className="mt-8 grid gap-2 sm:grid-cols-1">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => void ask(s)}
                    className="group flex items-center justify-between rounded-lg border border-line bg-surface px-4 py-3 text-left text-sm transition-colors hover:border-accent hover:bg-accent-soft"
                  >
                    {s}
                    <SendIcon className="text-ink-3 transition-colors group-hover:text-accent" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <ol className="space-y-7">
            {messages.map((m) => (
              <li key={m.id} className="rise">
                {m.role === "USER" ? (
                  <div className="flex flex-col items-end gap-1.5">
                    <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-accent px-4 py-2.5 text-[15px] leading-relaxed text-accent-ink">
                      {m.content}
                    </div>
                    {m.failed && (
                      <button
                        onClick={() => void ask(m.content, m.id)}
                        className="flex items-center gap-1.5 text-xs font-medium text-danger hover:underline"
                      >
                        <RefreshIcon width={13} height={13} />
                        Not sent. Try again
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex gap-3">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent-soft font-display text-sm font-semibold text-accent">
                      M
                    </div>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <AnswerBlock text={m.content} citations={m.citations ?? []} />
                    </div>
                  </div>
                )}
              </li>
            ))}

            {sending && (
              <li className="flex gap-3" aria-label="Looking through your documents">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent-soft font-display text-sm font-semibold text-accent">
                  M
                </div>
                <div className="flex items-center gap-2 pt-1.5 text-sm text-ink-3">
                  <span className="flex gap-1">
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className="dot h-1.5 w-1.5 rounded-full bg-accent"
                        style={{ animationDelay: `${i * 0.16}s` }}
                      />
                    ))}
                  </span>
                  Reading your documents
                </div>
              </li>
            )}
          </ol>
          <div ref={bottom} />
        </div>
      </div>

      <div className="border-t border-line bg-bg px-4 pb-4 pt-3 sm:px-6">
        <div className="mx-auto w-full max-w-3xl">
          <div className="flex items-end gap-2 rounded-xl border border-line bg-surface p-2 transition-colors focus-within:border-accent">
            <textarea
              ref={box}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKey}
              rows={1}
              maxLength={1000}
              placeholder="Ask about leave, equipment, policies…"
              aria-label="Your question"
              className="max-h-44 min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-[15px] placeholder:text-ink-3 focus:outline-none"
            />
            <button
              onClick={submit}
              disabled={!draft.trim() || sending}
              aria-label="Send question"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-30"
            >
              <SendIcon width={17} height={17} />
            </button>
          </div>
          <p className="mt-1.5 text-center text-[11px] text-ink-3">
            Enter to send · Shift+Enter for a new line
          </p>
        </div>
      </div>
    </div>
  );
}
