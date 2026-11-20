import { cn } from "@/lib/utils";

/** Location pin holding an open-ended wrench — the FieldWrench Pro mark. Colors come from theme tokens. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-block h-7 w-7 shrink-0", className)} aria-hidden="true">
      <svg viewBox="0 0 64 64" className="h-full w-full">
        <path
          d="M32 3C18.7 3 9 12.6 9 24.5 9 39.5 32 61 32 61S55 39.5 55 24.5C55 12.6 45.3 3 32 3Z"
          className="fill-primary"
        />
        <g transform="rotate(40 32 25)">
          <circle cx="32" cy="16" r="9" className="fill-primary-foreground" />
          <rect x="29" y="22" width="6" height="21" rx="3" className="fill-primary-foreground" />
          <rect x="28.3" y="4" width="7.4" height="11" className="fill-primary" />
        </g>
      </svg>
    </span>
  );
}
