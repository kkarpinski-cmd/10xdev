type PostResult =
  { status: "saved"; page: Response } | { status: "refused"; message: string | null; page: Response | null };

/**
 * Sends a form without leaving the page, so the page keeps its scroll position. The endpoint answers with a redirect
 * to the band page, as it does for a plain POST, so the final address carries the result.
 * `message` is null when the server gave no reason; `page` is null when it gave no band page. A signed-out user goes to sign-in.
 */
export async function postInPlace(
  action: string,
  fields: Record<string, string>,
  bandId: string,
  errorParam: string,
): Promise<PostResult> {
  try {
    const page = await fetch(action, { method: "POST", body: new URLSearchParams(fields) });
    const target = new URL(page.url);
    if (target.pathname === "/auth/signin") {
      window.location.assign(target);
      return { status: "refused", message: null, page: null };
    }
    const message = target.searchParams.get(errorParam);
    if (target.pathname !== `/bands/${encodeURIComponent(bandId)}`) {
      return { status: "refused", message, page: null };
    }
    if (message !== null) {
      return { status: "refused", message, page };
    }
    return { status: "saved", page };
  } catch {
    return { status: "refused", message: null, page: null };
  }
}
