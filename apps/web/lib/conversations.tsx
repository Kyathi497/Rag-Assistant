"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { api } from "./api";
import type { ConversationSummary, Page } from "./types";

interface ConversationsValue {
  items: ConversationSummary[];
  loading: boolean;
  refresh(): Promise<void>;
  rename(id: string, title: string): Promise<void>;
  remove(id: string): Promise<void>;
}

const Ctx = createContext<ConversationsValue | null>(null);

export function ConversationsProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const page = await api<Page<ConversationSummary>>("/conversations?pageSize=100");
      setItems(page.items);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh().catch(() => undefined);
  }, [refresh]);

  const rename = useCallback(async (id: string, title: string) => {
    const updated = await api<ConversationSummary>(`/conversations/${id}`, {
      method: "PATCH",
      json: { title },
    });
    setItems((list) => list.map((c) => (c.id === id ? updated : c)));
  }, []);

  const remove = useCallback(async (id: string) => {
    await api(`/conversations/${id}`, { method: "DELETE" });
    setItems((list) => list.filter((c) => c.id !== id));
  }, []);

  const value = useMemo(
    () => ({ items, loading, refresh, rename, remove }),
    [items, loading, refresh, rename, remove],
  );
  return <Ctx value={value}>{children}</Ctx>;
}

export function useConversations(): ConversationsValue {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useConversations must be used inside ConversationsProvider");
  return ctx;
}
