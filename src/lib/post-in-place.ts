type PostResult =
  { status: "saved"; page: string } | { status: "refused"; message: string | null; page: string | null };

let lastPost: Promise<unknown> = Promise.resolve();

/**
 * Sends a form without leaving the page, so the page keeps its scroll position. The endpoint answers with a redirect
 * to the band page, as it does for a plain POST, so the final address carries the result.
 * `message` is null when the server gave no reason; `page` is null when it gave no band page. A signed-out user goes to sign-in,
 * and an account without a name to the page that asks for it, which leads back to the band.
 * Posts go one after another, so an older copy of the page cannot arrive last and cover a newer one.
 */
export function postInPlace(
  action: string,
  fields: Record<string, string>,
  bandId: string,
  errorParam: string,
): Promise<PostResult> {
  const post = lastPost.then(() => send(action, fields, bandId, errorParam));
  lastPost = post;
  return post;
}

async function send(
  action: string,
  fields: Record<string, string>,
  bandId: string,
  errorParam: string,
): Promise<PostResult> {
  try {
    const response = await fetch(action, { method: "POST", body: new URLSearchParams(fields) });
    const target = new URL(response.url);
    if (target.pathname === "/auth/signin" || target.pathname === "/account/name") {
      window.location.assign(target);
      return { status: "refused", message: null, page: null };
    }
    const message = target.searchParams.get(errorParam);
    if (target.pathname !== `/bands/${encodeURIComponent(bandId)}`) {
      return { status: "refused", message, page: null };
    }
    // A saved change with an unreadable page gives an empty one, which makes the caller reload.
    const page = await response.text().catch(() => "");
    if (message !== null) {
      return { status: "refused", message, page };
    }
    return { status: "saved", page };
  } catch {
    return { status: "refused", message: null, page: null };
  }
}
