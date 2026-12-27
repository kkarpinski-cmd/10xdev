import { postInPlace } from "@/lib/post-in-place";
import { refreshBandPage } from "@/lib/refresh-band-page";

export const VOTING_ROUND_TITLE_ID = "voting-round-title";
export const SETLIST_TITLE_ID = "setlist-title";

/**
 * Moves the person to the setlist when the page has no running round any more. Returns false when a round is still on.
 * Only for a skip, because a cancelled round leaves no new setlist.
 */
export function showSetlistOfEndedRound(): boolean {
  const title = document.getElementById(SETLIST_TITLE_ID);
  if (!title || document.getElementById("voting-round")?.dataset.running !== "false") return false;
  title.focus({ preventScroll: true });
  // The region has the margin for the top bar.
  document.getElementById("setlist")?.scrollIntoView();
  return true;
}

/**
 * Starts or cancels a round without leaving the page. The strip then shows the current state, also after a refusal,
 * because the round may have changed in the meantime; the server renders the reason in it.
 * Returns the error to show when the server could not be reached.
 */
export async function changeVotingRound(
  action: string,
  fields: Record<string, string>,
  bandId: string,
  onSaved: () => void,
): Promise<string | null> {
  const result = await postInPlace(action, fields, bandId, "roundError");
  const strip = document.getElementById("voting-round");
  if (result.page === null || !strip) {
    return "Could not reach the server. Try again";
  }

  if (refreshBandPage(result.page, strip)) {
    // The pressed button is gone, so the keyboard would start again from the top of the page.
    // A member has no strip without a round, so the setlist is the next best place.
    const title = document.getElementById(VOTING_ROUND_TITLE_ID) ?? document.getElementById(SETLIST_TITLE_ID);
    title?.focus({ preventScroll: true });
    if (result.status === "saved") onSaved();
  }
  return null;
}
