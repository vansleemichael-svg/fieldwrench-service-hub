/** Only docs pages may be post-login destinations from ?next= (blocks open redirects). */
const DOCS_PREFIX = "https://docs.fieldwrenchpro.com/";

export function safeDocsNext(next: unknown): string | null {
  if (typeof next !== "string" || !next.startsWith(DOCS_PREFIX)) return null;
  try {
    const u = new URL(next);
    if (u.protocol !== "https:" || u.hostname !== "docs.fieldwrenchpro.com" || u.port !== "" || u.username || u.password) return null;
    return u.href;
  } catch {
    return null;
  }
}
