"use client";

import { useRef, useState, type DragEvent } from "react";
import { uploadDocument } from "@/lib/api";
import { useToast } from "@/lib/toast";
import type { DocumentItem, Visibility } from "@/lib/types";
import { UploadIcon } from "../icons";
import { Button, Field, inputClass } from "../ui";

export const VISIBILITY_LABEL: Record<Visibility, string> = {
  PUBLIC: "Everyone",
  DEPARTMENT: "My department",
  RESTRICTED: "Only people I pick",
};

const ACCEPT = ".pdf,.docx,.txt";

export function UploadPanel({ onUploaded }: { onUploaded: () => void }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("DEPARTMENT");
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);

  function pick(f: File | undefined) {
    if (!f) return;
    setFile(f);
    setTitle(f.name.replace(/\.[^.]+$/, ""));
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    pick(e.dataTransfer.files[0]);
  }

  async function upload() {
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    if (title.trim()) form.append("title", title.trim());
    form.append("visibility", visibility);
    setProgress(0);
    try {
      const res = await uploadDocument<DocumentItem & { duplicate: boolean }>(form, setProgress);
      if (res.duplicate) toast.ok(`"${res.title}" was already uploaded, so nothing changed.`);
      else toast.ok("Uploaded. Indexing has started.");
      setFile(null);
      setTitle("");
      onUploaded();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setProgress(null);
    }
  }

  const uploading = progress !== null;

  return (
    <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
      {!file ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-9 text-center transition-colors ${
            dragging ? "border-accent bg-accent-soft" : "border-line"
          }`}
        >
          <UploadIcon width={26} height={26} className={dragging ? "text-accent" : "text-ink-3"} />
          <p className="mt-3 text-sm font-medium">
            {dragging ? "Drop it here" : "Drag a file here, or"}{" "}
            {!dragging && (
              <button
                type="button"
                className="text-accent underline-offset-4 hover:underline"
                onClick={() => input.current?.click()}
              >
                browse
              </button>
            )}
          </p>
          <p className="mt-1 text-xs text-ink-3">PDF, Word (.docx) or plain text</p>
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      ) : (
        <div className="rise space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-md bg-sunken px-3 py-2 text-sm">
            <span className="truncate font-medium">{file.name}</span>
            <button
              className="shrink-0 text-xs text-ink-3 hover:text-danger disabled:opacity-40"
              disabled={uploading}
              onClick={() => setFile(null)}
            >
              Remove
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Title">
              <input
                className={inputClass}
                value={title}
                maxLength={200}
                onChange={(e) => setTitle(e.target.value)}
                disabled={uploading}
              />
            </Field>
            <Field label="Who can see it">
              <select
                className={inputClass}
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as Visibility)}
                disabled={uploading}
              >
                {(Object.keys(VISIBILITY_LABEL) as Visibility[]).map((v) => (
                  <option key={v} value={v}>
                    {VISIBILITY_LABEL[v]}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {uploading && (
            <div
              role="progressbar"
              aria-valuenow={Math.round(progress * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 overflow-hidden rounded-full bg-sunken"
            >
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-150"
                style={{ width: `${Math.max(4, progress * 100)}%` }}
              />
            </div>
          )}

          <div className="flex justify-end">
            <Button variant="primary" onClick={upload} disabled={uploading || !title.trim()}>
              <UploadIcon />
              {uploading ? "Uploading…" : "Upload document"}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
