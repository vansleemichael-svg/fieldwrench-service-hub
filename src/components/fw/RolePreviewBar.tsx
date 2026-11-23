import { Eye, X } from "lucide-react";
import { PREVIEW_ROLES, setRolePreview, useRolePreview, type PreviewRole } from "@/lib/rolePreview";

/**
 * Dev-only role preview bar. Rendered only in dev builds; it changes what the
 * UI hides, never what the database allows.
 */
export function RolePreviewBar() {
  const role = useRolePreview();
  if (!import.meta.env.DEV) return null;
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-accent px-3 py-1.5 text-xs text-accent-foreground" role="region" aria-label="Role preview">
      <Eye className="h-3.5 w-3.5" aria-hidden />
      <span className="font-medium">Preview as</span>
      <select
        aria-label="Preview as role"
        value={role ?? ""}
        onChange={(e) => setRolePreview((e.target.value || null) as PreviewRole | null)}
        className="h-7 rounded border bg-background px-1.5 text-xs text-foreground"
      >
        <option value="">My real role</option>
        {(Object.keys(PREVIEW_ROLES) as PreviewRole[]).map((r) => (
          <option key={r} value={r}>{PREVIEW_ROLES[r].label}</option>
        ))}
      </select>
      {role && (
        <>
          <span className="text-muted-foreground">Preview only hides things — the database still enforces your real permissions.</span>
          <button type="button" aria-label="Clear role preview" onClick={() => setRolePreview(null)} className="grid h-7 w-7 place-items-center rounded hover:bg-background">
            <X className="h-3.5 w-3.5" />
          </button>
        </>
      )}
    </div>
  );
}
