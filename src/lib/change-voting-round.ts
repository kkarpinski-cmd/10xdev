import { postInPlace } from "@/lib/post-in-place";
import { refreshBandPage } from "@/lib/refresh-band-page";

export const VOTING_ROUND_TITLE_ID = "voting-round-title";
/** The title of the setlist, or of what stands in its place before the first one. */
export const SETLIST_TITLE_ID = "setlist-title";

/**
 * Moves the person to the setlist when the page has no running round any more. Returns false when a round is still on,
 * and when the band has no setlist, because the round was cancelled in the meantime.
 * Only for a skip, because a cancelled round leaves no new setlist.
 */
export function showSetlistOfEndedRound(): boolean {
  const setlist = document.getElementById("setlist");
  const title = document.getElementById(SETLIST_TITLE_ID);
  if (!title || setlist?.dataset.ready !== "true") return false;
  if (document.getElementById("voting-round")?.dataset.running !== "false") return false;
  title.focus({ preventScroll: true });
  // The region has the margin for the top bar.
  setlist.scrollIntoView();
  return true;
}

/**
 * The region that stays in place during the change. It is the round, unless the person starts one from the pool, under
 * a setlist, with the place for the round already scrolled away. Then the pool would jump down by the whole round.
 */
function regionToKeep(strip: HTMLElement): HTMLElement {
  const startsFromPool =
    strip.dataset.running === "false" && document.getElementById("setlist")?.dataset.ready === "true";
  if (!startsFromPool || strip.getBoundingClientRect().top >= 0) return strip;
  return document.getElementById("pool-header") ?? strip;
}

/**
 * Starts or cancels a round without leaving the page. The page then shows the current state, also after a refusal,
 * because the round may have changed in the meantime; the server renders the reason in the strip.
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

  const kept = regionToKeep(strip);
  if (refreshBandPage(result.page, kept)) {
    // The pressed button is gone, so the keyboard would start again from the top of the page.
    // Without a round there is no strip, so the setlist is the next best place.
    const title = document.getElementById(VOTING_ROUND_TITLE_ID) ?? document.getElementById(SETLIST_TITLE_ID);
    title?.focus({ preventScroll: true });
    if (result.status === "saved") {
      onSaved();
    } else if (kept !== strip) {
      // The reason is in the strip, which is out of sight.
      strip.scrollIntoView();
    }
  }
  return null;
}
