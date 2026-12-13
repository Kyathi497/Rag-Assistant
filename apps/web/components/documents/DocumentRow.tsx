"use client";

import { useEffect, useState } from "react";
import { api, formatBytes, timeAgo } from "@/lib/api";
import { useToast } from "@/lib/toast";
import type { DocumentItem, Visibility } from "@/lib/types";
import {
  ChevronIcon,
  DownloadIcon,
  FileIcon,
  RefreshIcon,
  TrashIcon,
} from "../icons";
import { Button, Field, inputClass } from "../ui";
import { StatusPill } from "./StatusPill";
import { VISIBILITY_LABEL } from "./UploadPanel";

export function DocumentRow({
  doc,
  canManage,
  open,
  onToggle,
  onChanged,
}: {
  doc: DocumentItem;
  canManage: boolean;
  open: boolean;
  onToggle: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [title, setTitle] = useState(doc.title);
  const [visibility, setVisibility] = useState<Visibility>(doc.visibility);
  const [busy, setBusy] = useState<null | "save" | "reindex" | "delete">(null);
  const [confirming, setConfirming] = useState(false);

  // Pick up changes made elsewhere (status polling, another tab).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTitle(doc.title);
    setVisibility(doc.visibility);
  }, [doc.title, doc.visibility]);

  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 3500);
    return () => clearTimeout(t);
  }, [confirming]);

  const dirty = title.trim() !== doc.title || visibility !== doc.visibility;

  async function run(kind: "save" | "reindex" | "delete", fn: () => Promise<void>, ok: string) {
    setBusy(kind);
    try {
      await fn();
      toast.ok(ok);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(null);
      setConfirming(false);
    }
  }

  return (
    <li className="border-b border-line last:border-b-0">
      <button
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-sunken/60"
      >
        <FileIcon width={18} height={18} className="shrink-0 text-ink-3" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{doc.title}</div>
          <div className="mt-0.5 truncate text-xs text-ink-3">
            {doc.fileName} · {formatBytes(doc.sizeBytes)} · {timeAgo(doc.createdAt)}
          </div>
        </div>
        <span className="hidden shrink-0 text-xs text-ink-2 sm:block">
          {VISIBILITY_LABEL[doc.visibility]}
          {doc.visibility === "DEPARTMENT" && doc.department ? ` · ${doc.department.name}` : ""}
        </span>
        <StatusPill status={doc.status} />
        <ChevronIcon
          className={`shrink-0 text-ink-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>

      <div className="reveal" data-open={open}>
        <div>
          <div className="space-y-4 bg-sunken/50 px-4 pb-4 pt-3 sm:pl-11">
            {doc.status === "FAILED" && (
              <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
                {doc.error ?? "Processing failed."}
              </p>
            )}

            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
              <Fact label="Version" value={`v${doc.version}`} />
              <Fact
                label="In search"
                value={doc.indexedVersion ? `v${doc.indexedVersion}` : "Not yet"}
              />
              <Fact label="Type" value={doc.mimeType.split("/").pop()?.toUpperCase() ?? "—"} />
              <Fact label="Updated" value={timeAgo(doc.updatedAt)} />
            </dl>

            {canManage && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Title">
                  <input
                    className={inputClass}
                    value={title}
                    maxLength={200}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </Field>
                <Field label="Who can see it">
                  <select
                    className={inputClass}
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as Visibility)}
                  >
                    {(Object.keys(VISIBILITY_LABEL) as Visibility[]).map((v) => (
                      <option key={v} value={v}>
                        {VISIBILITY_LABEL[v]}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`/api/documents/${doc.id}/file`}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-[13px] font-medium transition-colors hover:bg-sunken"
              >
                <DownloadIcon /> Download
              </a>

              {canManage && (
                <>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={!dirty || !title.trim() || busy !== null}
                    onClick={() =>
                      run(
                        "save",
                        () =>
                          api(`/documents/${doc.id}`, {
                            method: "PATCH",
                            json: { title: title.trim(), visibility },
                          }),
                        "Saved",
                      )
                    }
                  >
                    {busy === "save" ? "Saving…" : "Save changes"}
                  </Button>

                  {(doc.status === "FAILED" || doc.status === "READY") && (
                    <Button
                      size="sm"
                      disabled={busy !== null}
                      onClick={() =>
                        run(
                          "reindex",
                          () => api(`/documents/${doc.id}/reindex`, { method: "POST" }),
                          "Indexing started again",
                        )
                      }
                    >
                      <RefreshIcon /> {doc.status === "FAILED" ? "Try again" : "Re-index"}
                    </Button>
                  )}

                  <span className="flex-1" />

                  {confirming ? (
                    <span className="rise flex items-center gap-1.5">
                      <span className="text-[13px] text-ink-2">Delete for everyone?</span>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busy !== null}
                        onClick={() =>
                          run(
                            "delete",
                            () => api(`/documents/${doc.id}`, { method: "DELETE" }),
                            "Document deleted",
                          )
                        }
                      >
                        {busy === "delete" ? "Deleting…" : "Yes, delete"}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                        Keep
                      </Button>
                    </span>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => setConfirming(true)}>
                      <TrashIcon /> Delete
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">{label}</dt>
      <dd className="mt-0.5 font-mono text-[13px]">{value}</dd>
    </div>
  );
}
