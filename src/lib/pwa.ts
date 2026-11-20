/**
 * The only place the app-shell service worker is registered.
 * Never registers in dev, inside iframes (editor preview) or on preview hosts;
 * in those contexts any stale /sw.js registration is removed instead.
 */
const SW = "/sw.js";
const PREVIEW_LABEL = /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/;

function refused(): boolean {
  if (!import.meta.env.PROD) return true;
  if (window.self !== window.top) return true;
  const host = window.location.hostname.toLowerCase();
  const label = host.split(".")[0] ?? "";
  const lovableHost = [".lovable.app", ".gpt-eng.com", ".gptengineer.run"].some((d) => host.endsWith(d));
  if (lovableHost && PREVIEW_LABEL.test(label)) return true;
  if (lovableHost && /^project--.+-dev$/.test(label)) return true;
  if (["lovableproject.com", "lovableproject-dev.com", "beta.lovable.dev"].some((d) => host === d || host.endsWith("." + d))) return true;
  if (new URLSearchParams(window.location.search).get("sw") === "off") return true;
  return false;
}

export async function registerServiceWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  if (refused()) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.filter((r) => r.active?.scriptURL.endsWith(SW)).map((r) => r.unregister()));
    return;
  }
  try {
    await navigator.serviceWorker.register(SW, { scope: "/" });
  } catch (e) {
    console.warn("Service worker registration failed", e);
  }
}
