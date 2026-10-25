/**
 * Where to go after signing in. Only paths on this site are allowed, so a link like
 * /login?next=https://evil.example can't send someone to another website after they sign in.
 */
export function safeNext(value: string | null | undefined, fallback = "/dashboard"): string {
  if (!value) return fallback;
  // Must be a path on this site: starts with one "/", not "//" or "/\" (which browsers treat as another host).
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f\\]/.test(value)) return fallback;
  try {
    const u = new URL(value, "http://x.invalid");
    if (u.origin !== "http://x.invalid") return fallback;
    return u.pathname + u.search + u.hash;
  } catch {
    return fallback;
  }
}
