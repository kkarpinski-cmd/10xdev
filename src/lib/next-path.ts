const DEFAULT_PATH = "/dashboard";
const ALLOWED_PATH = /^\/(dashboard|bands|invite)(\/|$)/;

/** Where to go after a detour. The address can come from anyone, so anything but a page of this app gives the dashboard. */
export function safeNextPath(next: unknown): string {
  if (typeof next !== "string" || !URL.canParse(next, "http://app.invalid")) return DEFAULT_PATH;
  const { origin, pathname, search } = new URL(next, "http://app.invalid");
  return origin === "http://app.invalid" && ALLOWED_PATH.test(pathname) ? pathname + search : DEFAULT_PATH;
}

export function namePagePath(next: string, error?: string): string {
  const params = new URLSearchParams({ next, ...(error ? { error } : {}) });
  return `/account/name?${params.toString()}`;
}
