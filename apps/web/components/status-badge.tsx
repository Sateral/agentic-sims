const styles: Record<string, string> = {
  queued: "bg-zinc-700/40 text-zinc-300",
  rendering: "bg-sky-500/15 text-sky-300",
  uploading: "bg-sky-500/15 text-sky-300",
  done: "bg-emerald-500/15 text-emerald-300",
  published: "bg-emerald-500/15 text-emerald-300",
  failed: "bg-rose-500/15 text-rose-300",
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${styles[status] ?? styles.queued}`}>{status}</span>;
}
