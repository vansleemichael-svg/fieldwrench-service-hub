import { useState, type ReactNode } from "react";
import { AlertTriangle, Inbox, Loader2, Moon, Sun, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { STATUS_DOT, STATUS_LABEL, type WoStatus, type WoPriority } from "@/lib/format";
import { Button } from "@/components/ui/button";

export function StatusBadge({ status, className }: { status: WoStatus; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border bg-card px-2 py-0.5 text-xs font-medium", className)}>
      <span className={cn("h-2 w-2 rounded-full", STATUS_DOT[status])} />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: WoPriority }) {
  if (priority === "normal" || priority === "low") return null;
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
        priority === "emergency" ? "bg-destructive text-destructive-foreground" : "bg-accent text-accent-foreground",
      )}
    >
      {priority}
    </span>
  );
}

export function PageHeader({ title, subtitle, actions, actionsClassName }: { title: string; subtitle?: ReactNode; actions?: ReactNode; actionsClassName?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 border-b bg-card px-4 py-3 md:gap-4 md:px-6 md:py-4">
      <div className="min-w-0">
        <h1 className="truncate font-display text-xl font-bold tracking-tight md:text-2xl">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className={cn("flex flex-wrap items-center gap-2", actionsClassName)}>{actions}</div>}
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-10 text-center">
      <Inbox className="h-6 w-6 text-muted-foreground" />
      <p className="font-medium">{title}</p>
      {hint && <p className="max-w-sm text-sm text-muted-foreground">{hint}</p>}
      {action}
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" /> {label}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div className="m-6 flex items-start gap-3 rounded-lg border border-destructive/30 bg-card p-4 text-sm">
      <AlertTriangle className="mt-0.5 h-4 w-4 text-destructive" />
      <div className="flex-1">
        <p className="font-medium">Couldn't load this data</p>
        <p className="text-muted-foreground">{(error as Error)?.message ?? "Unknown error"}</p>
      </div>
      {retry && (
        <Button size="sm" variant="outline" onClick={retry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export function Section({ title, actions, children, className }: { title: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("min-w-0 rounded-lg border bg-card", className)}>
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2.5 md:px-4">
        <h2 className="min-w-0 truncate text-sm font-semibold">{title}</h2>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </div>
      <div className="min-w-0 p-3 md:p-4">{children}</div>
    </section>
  );
}

/** Aligned label/value tables for editable settings, including narrow phone screens. */
export function SettingsTable({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <h2 className="border-b py-3 text-sm font-semibold">{title}</h2>
      <table aria-label={title} className="settings-table w-full table-fixed text-sm">
        <colgroup><col className="w-[38%] md:w-[32%]" /><col /></colgroup>
        <thead className="sr-only"><tr><th scope="col">Setting</th><th scope="col">Value</th></tr></thead>
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}

export function SettingsRow({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return <tr className="border-b"><th scope="row" className="py-2 pr-3 text-left align-middle font-medium"><label htmlFor={htmlFor}>{label}</label></th><td className="min-w-0 py-2">{children}</td></tr>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children || <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}

export function DemoTag() {
  return <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">demo</span>;
}

export function ThemeToggle({ className }: { className?: string }) {
  return (
    <button
      type="button"
      aria-label="Toggle dark mode"
      className={cn("rounded-md p-2 hover:bg-rail-active", className)}
      onClick={() => {
        const dark = document.documentElement.classList.toggle("dark");
        localStorage.setItem("fw-theme", dark ? "dark" : "light");
      }}
    >
      <Sun className="hidden h-4 w-4 dark:block" />
      <Moon className="h-4 w-4 dark:hidden" />
    </button>
  );
}

/** Short Wintac-style status code chip (e.g. "O", "!"), colored from the editable status code list. */
export function StatusCodeBadge({ code, title, className }: { code: { code: string; label: string; color: string } | null | undefined; title?: boolean; className?: string }) {
  if (!code) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", className)} title={code.label}>
      <span className="grid h-6 min-w-6 place-items-center rounded px-1 font-mono text-xs font-bold text-primary-foreground" style={{ background: code.color }}>{code.code}</span>
      {title && code.label}
    </span>
  );
}

/** Inline collapsible section (native <details>) — used instead of popups for rarely-used fields. */
/** Compact two-step inline delete: a Delete button that expands into an inline confirm row. No modal, no bubble popup. */
export function ConfirmDelete({ label, onConfirm, busy, className }: { label: string; onConfirm: () => void; busy?: boolean; className?: string }) {
  const [armed, setArmed] = useState(false);
  if (!armed)
    return (
      <Button type="button" size="sm" variant="ghost" className={cn("text-destructive", className)} aria-label={`Delete ${label}`} onClick={(e) => { e.stopPropagation(); setArmed(true); }}>
        <Trash2 /> Delete
      </Button>
    );
  return (
    <span role="alert" className={cn("inline-flex max-w-full flex-wrap items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-2 py-1 text-xs", className)} onClick={(e) => e.stopPropagation()}>
      <span>Delete {label}? This cannot be undone.</span>
      <Button type="button" size="sm" variant="destructive" className="h-7 px-2" disabled={busy} onClick={onConfirm}>{busy ? "Deleting…" : "Delete"}</Button>
      <Button type="button" size="sm" variant="ghost" className="h-7 px-2" disabled={busy} onClick={() => setArmed(false)}>Cancel</Button>
    </span>
  );
}

export function More({ title = "More details", children, defaultOpen, className }: { title?: string; children: ReactNode; defaultOpen?: boolean; className?: string }) {
  return (
    <details className={cn("group rounded-lg border bg-card", className)} open={defaultOpen}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 text-sm font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
        {title}
        <span className="text-xs transition-transform group-open:rotate-180">▾</span>
      </summary>
      <div className="border-t p-4">{children}</div>
    </details>
  );
}
