"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SESSION_EXPIRED } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ConversationsProvider, useConversations } from "@/lib/conversations";
import { useToast } from "@/lib/toast";
import type { ConversationSummary } from "@/lib/types";
import {
  ChatIcon,
  CheckIcon,
  CloseIcon,
  FileIcon,
  Logo,
  LogoutIcon,
  MenuIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from "./icons";
import { Spinner } from "./ui";

export function AppShell({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    if (user === null) router.replace("/login");
  }, [user, router]);

  useEffect(() => {
    const onExpired = () => router.replace("/login");
    window.addEventListener(SESSION_EXPIRED, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED, onExpired);
  }, [router]);

  // Close the drawer after navigating on small screens.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDrawer(false);
  }, [pathname]);

  if (!user) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  return (
    <ConversationsProvider>
      <div className="flex h-dvh overflow-hidden">
        {/* Desktop sidebar */}
        <aside className="hidden w-72 shrink-0 border-r border-line bg-sunken md:flex md:flex-col">
          <Sidebar />
        </aside>

        {/* Mobile drawer */}
        {drawer && (
          <div className="fixed inset-0 z-40 md:hidden">
            <button
              aria-label="Close menu"
              className="absolute inset-0 bg-black/40"
              onClick={() => setDrawer(false)}
            />
            <aside className="rise absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-line bg-sunken">
              <Sidebar />
            </aside>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-12 items-center gap-2 border-b border-line px-3 md:hidden">
            <button
              aria-label="Open menu"
              className="rounded-md p-2 text-ink-2 hover:bg-sunken"
              onClick={() => setDrawer(true)}
            >
              <MenuIcon width={18} height={18} />
            </button>
            <Logo size={20} />
            <span className="font-display font-semibold">Marginalia</span>
          </header>
          <main className="min-h-0 flex-1">{children}</main>
        </div>
      </div>
    </ConversationsProvider>
  );
}

function Sidebar() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const onChat = pathname.startsWith("/chat");
  const onDocs = pathname.startsWith("/documents");

  return (
    <>
      <div className="flex items-center gap-2.5 px-5 pb-3 pt-5">
        <Logo size={24} />
        <span className="font-display text-lg font-semibold">Marginalia</span>
      </div>

      <nav className="space-y-0.5 px-3" aria-label="Main">
        <NavLink href="/chat" active={onChat} icon={<ChatIcon />}>
          Ask
        </NavLink>
        <NavLink href="/documents" active={onDocs} icon={<FileIcon />}>
          Documents
        </NavLink>
      </nav>

      <div className="mx-3 mt-4 flex items-center justify-between px-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">
          Conversations
        </span>
        <Link
          href="/chat"
          aria-label="New conversation"
          className="rounded-md p-1.5 text-ink-2 transition-colors hover:bg-bg hover:text-accent"
        >
          <PlusIcon />
        </Link>
      </div>

      <ConversationList />

      <div className="border-t border-line p-3">
        <div className="flex items-center gap-3 rounded-md px-2 py-1.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft font-display text-sm font-semibold text-accent">
            {user?.name.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{user?.name}</div>
            <div className="font-mono text-[11px] uppercase tracking-wide text-ink-3">
              {user?.role.toLowerCase()}
            </div>
          </div>
          <button
            aria-label="Sign out"
            title="Sign out"
            className="rounded-md p-2 text-ink-2 transition-colors hover:bg-bg hover:text-danger"
            onClick={async () => {
              await logout();
              router.replace("/login");
            }}
          >
            <LogoutIcon />
          </button>
        </div>
      </div>
    </>
  );
}

function NavLink({
  href,
  active,
  icon,
  children,
}: {
  href: string;
  active: boolean;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors ${
        active ? "bg-surface text-accent shadow-[inset_2px_0_0_var(--accent)]" : "text-ink-2 hover:bg-bg hover:text-ink"
      }`}
    >
      {icon}
      {children}
    </Link>
  );
}

function ConversationList() {
  const { items, loading } = useConversations();
  const pathname = usePathname();
  const activeId = pathname.startsWith("/chat/") ? pathname.split("/")[2] : null;

  return (
    <div className="mt-1 min-h-0 flex-1 overflow-y-auto px-3 pb-2">
      {loading ? (
        <div className="space-y-2 px-2 pt-2" aria-hidden="true">
          {[60, 80, 50].map((w) => (
            <div key={w} className="h-4 animate-pulse rounded bg-line" style={{ width: `${w}%` }} />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="px-2 pt-2 text-sm leading-relaxed text-ink-3">
          Your questions will show up here, newest first.
        </p>
      ) : (
        <ul className="space-y-0.5">
          {items.map((c) => (
            <ConversationRow key={c.id} conversation={c} active={c.id === activeId} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ConversationRow({
  conversation,
  active,
}: {
  conversation: ConversationSummary;
  active: boolean;
}) {
  const { rename, remove } = useConversations();
  const toast = useToast();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(conversation.title);
  const [confirming, setConfirming] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  // Ask before deleting, but don't leave the question open forever.
  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 3500);
    return () => clearTimeout(t);
  }, [confirming]);

  async function save() {
    const next = title.trim();
    setEditing(false);
    if (!next || next === conversation.title) {
      setTitle(conversation.title);
      return;
    }
    try {
      await rename(conversation.id, next);
    } catch (e) {
      setTitle(conversation.title);
      toast.error(e instanceof Error ? e.message : "Could not rename");
    }
  }

  async function del() {
    try {
      await remove(conversation.id);
      if (active) router.replace("/chat");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not delete");
    }
  }

  if (editing) {
    return (
      <li className="px-1 py-0.5">
        <input
          ref={input}
          value={title}
          maxLength={100}
          aria-label="Conversation title"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") void save();
            if (e.key === "Escape") {
              setTitle(conversation.title);
              setEditing(false);
            }
          }}
          className="h-8 w-full rounded-md border border-accent bg-surface px-2 text-sm focus:outline-none"
        />
      </li>
    );
  }

  return (
    <li className="group relative">
      <Link
        href={`/chat/${conversation.id}`}
        aria-current={active ? "page" : undefined}
        className={`block truncate rounded-md py-2 pl-2.5 pr-14 text-sm transition-colors ${
          active ? "bg-surface font-medium" : "text-ink-2 hover:bg-bg hover:text-ink"
        }`}
      >
        {conversation.title}
      </Link>
      <div
        className={`absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5 transition-opacity ${
          confirming ? "opacity-100" : "opacity-0 focus-within:opacity-100 group-hover:opacity-100"
        }`}
      >
        {confirming ? (
          <>
            <button
              aria-label="Confirm delete"
              className="rounded p-1.5 text-danger hover:bg-danger-soft"
              onClick={del}
            >
              <CheckIcon />
            </button>
            <button
              aria-label="Cancel delete"
              className="rounded p-1.5 text-ink-2 hover:bg-bg"
              onClick={() => setConfirming(false)}
            >
              <CloseIcon />
            </button>
          </>
        ) : (
          <>
            <button
              aria-label="Rename conversation"
              className="rounded p-1.5 text-ink-3 hover:bg-bg hover:text-ink"
              onClick={() => setEditing(true)}
            >
              <PencilIcon />
            </button>
            <button
              aria-label="Delete conversation"
              className="rounded p-1.5 text-ink-3 hover:bg-bg hover:text-danger"
              onClick={() => setConfirming(true)}
            >
              <TrashIcon />
            </button>
          </>
        )}
      </div>
    </li>
  );
}
