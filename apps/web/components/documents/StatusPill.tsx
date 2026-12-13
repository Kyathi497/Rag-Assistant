import type { DocStatus } from "@/lib/types";

const styles: Record<DocStatus, { label: string; cls: string; pulse?: boolean }> = {
  UPLOADED: { label: "Queued", cls: "bg-warn-soft text-warn", pulse: true },
  PROCESSING: { label: "Indexing", cls: "bg-warn-soft text-warn", pulse: true },
  READY: { label: "Ready", cls: "bg-accent-soft text-accent" },
  FAILED: { label: "Failed", cls: "bg-danger-soft text-danger" },
};

export function StatusPill({ status }: { status: DocStatus }) {
  const s = styles[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${s.cls}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full bg-current ${s.pulse ? "dot" : ""}`}
      />
      {s.label}
    </span>
  );
}
