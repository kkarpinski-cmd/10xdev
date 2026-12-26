import type { AstroCookies } from "astro";
import { isInviteToken } from "@/lib/services/invites";

const INVITE_COOKIE = "band-invite";
const INVITE_PATH = /^\/invite\/([^/?]+)\/?(?:\?|$)/;
const MAX_AGE_SECONDS = 60 * 60 * 24;

/** The token segment of `/invite/{token}`, or "" for any other path. The path may carry a query. */
export function inviteTokenFromPath(pathname: string): string {
  return INVITE_PATH.exec(pathname)?.[1] ?? "";
}

/** Keeps the invite until sign-in. A value that is not a token sets nothing. */
export function rememberInvite(cookies: AstroCookies, url: URL, token: string): void {
  if (!isInviteToken(token)) {
    return;
  }
  cookies.set(INVITE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
    secure: url.protocol === "https:",
  });
}

/** Deletes the remembered invite and returns its token, or null when there is none or the value is not a token. */
export function takeRememberedInvite(cookies: AstroCookies): string | null {
  if (!cookies.has(INVITE_COOKIE)) {
    return null;
  }
  const token = cookies.get(INVITE_COOKIE)?.value ?? "";
  // The browser only drops the cookie when the path matches the one it was set with.
  cookies.delete(INVITE_COOKIE, { path: "/" });
  return isInviteToken(token) ? token : null;
}
