"use client";

import { Fragment, useState } from "react";
import type { Citation } from "@/lib/types";
import { CheckIcon, ChevronIcon, DownloadIcon } from "../icons";

/**
 * An assistant answer. The [n] markers in the text are live: clicking one opens
 * the matching source underneath, with the exact passage the model used.
 */
export function AnswerBlock({
  text,
  citations,
}: {
  text: string;
  citations: Citation[];
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const byNumber = new Map(citations.map((c) => [c.number, c]));

  const toggle = (n: number) => setOpen((cur) => (cur === n ? null : n));

  async function copy() {
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div>
      <p className="whitespace-pre-wrap text-[15px] leading-[1.7]">
        {text.split(/(\[\d+\])/g).map((part, i) => {
          const m = /^\[(\d+)\]$/.exec(part);
          const n = m ? Number(m[1]) : null;
          if (n === null || !byNumber.has(n)) return <Fragment key={i}>{part}</Fragment>;
          return (
            <button
              key={i}
              onClick={() => toggle(n)}
              aria-label={`Show source ${n}`}
              aria-expanded={open === n}
              className={`mx-0.5 -translate-y-1 rounded px-1 font-mono text-[10.5px] font-semibold transition-colors ${
                open === n
                  ? "bg-accent text-accent-ink"
                  : "bg-accent-soft text-accent hover:bg-accent hover:text-accent-ink"
              }`}
            >
              {n}
            </button>
          );
        })}
      </p>

      {citations.length > 0 && (
        <div className="mt-3.5">
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
            {citations.length === 1 ? "Source" : `${citations.length} sources`}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {citations.map((c) => (
              <button
                key={c.number}
                onClick={() => toggle(c.number)}
                aria-expanded={open === c.number}
                className={`group flex max-w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                  open === c.number
                    ? "border-accent bg-accent-soft"
                    : "border-line bg-surface hover:border-ink-3"
                }`}
              >
                <span className="font-mono text-[11px] font-semibold text-accent">{c.number}</span>
                <span className="truncate">{c.documentTitle}</span>
                {c.page !== null && (
                  <span className="shrink-0 font-mono text-[11px] text-ink-3">p.{c.page}</span>
                )}
                <ChevronIcon
                  width={14}
                  height={14}
                  className={`shrink-0 text-ink-3 transition-transform duration-200 ${
                    open === c.number ? "rotate-180" : ""
                  }`}
                />
              </button>
            ))}
          </div>

          {citations.map((c) => (
            <div key={c.number} className="reveal" data-open={open === c.number}>
              <div>
                <SourceCard citation={c} />
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-2 -ml-1.5">
        <button
          onClick={copy}
          className="flex items-center gap-1.5 rounded px-1.5 py-1 text-xs text-ink-3 transition-colors hover:bg-sunken hover:text-ink"
        >
          {copied ? <CheckIcon width={13} height={13} /> : null}
          {copied ? "Copied" : "Copy answer"}
        </button>
      </div>
    </div>
  );
}

function SourceCard({ citation: c }: { citation: Citation }) {
  const where = [c.page !== null ? `Page ${c.page}` : null, c.heading].filter(Boolean);
  return (
    <figure className="mt-2 rounded-md border-l-2 border-accent bg-sunken px-4 py-3">
      <blockquote className="text-sm leading-relaxed text-ink-2">
        “{c.snippet.trim()}
        {c.snippet.length >= 300 ? "…" : ""}”
      </blockquote>
      <figcaption className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
        <span>
          <span className="font-medium text-ink-2">{c.documentTitle}</span>
          {where.length > 0 && <> · {where.join(" · ")}</>}
          <> · v{c.version}</>
        </span>
        <a
          href={`/api/documents/${c.documentId}/file`}
          className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
        >
          <DownloadIcon width={13} height={13} />
          Open file
        </a>
      </figcaption>
    </figure>
  );
}
