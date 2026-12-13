"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useToast } from "@/lib/toast";
import type { DocStatus, DocumentItem, Page } from "@/lib/types";
import { SearchIcon } from "../icons";
import { Button, Spinner } from "../ui";
import { DocumentRow } from "./DocumentRow";
import { UploadPanel } from "./UploadPanel";

const PAGE_SIZE = 15;
const FILTERS: { value: DocStatus | ""; label: string }[] = [
  { value: "", label: "All" },
  { value: "READY", label: "Ready" },
  { value: "PROCESSING", label: "Indexing" },
  { value: "FAILED", label: "Failed" },
];

export function DocumentsView() {
  const { user } = useAuth();
  const toast = useToast();
  const canManage = user?.role === "ADMIN" || user?.role === "EDITOR";

  const [data, setData] = useState<Page<DocumentItem> | null>(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<DocStatus | "">("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const requestId = useRef(0);

  // Wait for a pause in typing before searching.
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(q.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(
    async (quiet = false) => {
      const id = ++requestId.current;
      if (!quiet) setLoading(true);
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
      if (query) params.set("q", query);
      // "Indexing" covers both queued and running files.
      if (status && status !== "PROCESSING") params.set("status", status);
      try {
        const res = await api<Page<DocumentItem>>(`/documents?${params}`);
        if (id !== requestId.current) return; // a newer request replaced this one
        setData(
          status === "PROCESSING"
            ? { ...res, items: res.items.filter((d) => d.status === "PROCESSING" || d.status === "UPLOADED") }
            : res,
        );
      } catch (e) {
        if (id === requestId.current && !quiet)
          toast.error(e instanceof Error ? e.message : "Could not load documents");
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    },
    [page, query, status, toast],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // Keep checking while anything is still being indexed.
  const working = data?.items.some((d) => d.status === "UPLOADED" || d.status === "PROCESSING");
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => void load(true), 3000);
    return () => clearInterval(t);
  }, [working, load]);

  const items = data?.items ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const filtering = query !== "" || status !== "";

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
        <header className="mb-6">
          <h1 className="font-display text-3xl font-medium tracking-tight">Documents</h1>
          <p className="mt-1.5 text-sm text-ink-2">
            {canManage
              ? "Everything here can be asked about, once it finishes indexing."
              : "The documents you can ask about. Editors and admins can add more."}
          </p>
        </header>

        {canManage && (
          <div className="mb-8">
            <UploadPanel onUploaded={() => (page === 1 ? void load(true) : setPage(1))} />
          </div>
        )}

        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div role="tablist" aria-label="Filter by status" className="flex gap-1 rounded-lg bg-sunken p-1">
            {FILTERS.map((f) => (
              <button
                key={f.label}
                role="tab"
                aria-selected={status === f.value}
                onClick={() => {
                  setStatus(f.value);
                  setPage(1);
                }}
                className={`rounded-md px-3 py-1 text-[13px] font-medium transition-colors ${
                  status === f.value ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="relative sm:w-64">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search by title"
              aria-label="Search documents by title"
              className="h-9 w-full rounded-md border border-line bg-surface pl-9 pr-3 text-sm placeholder:text-ink-3 transition-colors hover:border-ink-3 focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-line bg-surface">
          {loading && !data ? (
            <div className="flex justify-center py-16">
              <Spinner className="h-6 w-6" />
            </div>
          ) : items.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="font-display text-xl">
                {filtering ? "Nothing matches that" : "No documents yet"}
              </p>
              <p className="mt-1.5 text-sm text-ink-2">
                {filtering
                  ? "Try a different word, or clear the filter."
                  : canManage
                    ? "Upload your first PDF or Word file above and it will be searchable in a minute."
                    : "Ask an editor to upload the files your team needs."}
              </p>
              {filtering && (
                <Button
                  className="mt-4"
                  onClick={() => {
                    setQ("");
                    setStatus("");
                  }}
                >
                  Clear filters
                </Button>
              )}
            </div>
          ) : (
            <ul className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
              {items.map((d) => (
                <DocumentRow
                  key={d.id}
                  doc={d}
                  canManage={!!canManage}
                  open={openId === d.id}
                  onToggle={() => setOpenId((cur) => (cur === d.id ? null : d.id))}
                  onChanged={() => void load(true)}
                />
              ))}
            </ul>
          )}
        </div>

        {data && data.total > PAGE_SIZE && (
          <div className="mt-4 flex items-center justify-between text-sm text-ink-2">
            <span>
              Page {page} of {totalPages} · {data.total} documents
            </span>
            <div className="flex gap-2">
              <Button size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
