## Tech app rules
- Staff "View as technician" state lives in sessionStorage via src/lib/techPreview.ts; the tech layout wraps pages in a disabled fieldset unless "Allow changes" is ticked and hides clock actions in preview.
- Tech layout owns one live subscription plus resume/reconnect recovery; job time/status actions use an atomic RLS RPC, and single-row saves require returned rows so revoked access cannot report success.
- Local unsaved job-note drafts are scoped by signed-in user, job and field; they survive removal from a schedule to prevent data loss.
- Technician notifications are coalesced at transaction commit from assignment/schedule triggers; recipient-only rows are channel-neutral payloads for future senders, preventing transient/no-op duplicate alerts.
