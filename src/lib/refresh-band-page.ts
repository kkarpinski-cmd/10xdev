/**
 * Always replaced. The form for a new song is not here, because a replaced form could not handle its own response.
 * The setlist size is replaced only when a round locks or unlocks it, to keep an unsaved size.
 */
const REGION_IDS = ["voting-round", "setlist", "pool-header", "song-pool"];
const SIZE_CARD_ID = "setlist-size";

/** Parsed scripts do not run, so islands that bring their loader with them would stay dead. A new copy runs. */
function runScripts(region: HTMLElement): void {
  for (const parsed of region.querySelectorAll("script")) {
    const script = document.createElement("script");
    for (const { name, value } of parsed.attributes) script.setAttribute(name, value);
    script.textContent = parsed.textContent;
    parsed.replaceWith(script);
  }
}

/**
 * Shows the round, the setlist, the pool, and the size lock from `page`, a fresh copy of the band page, and keeps
 * `anchor` at the same height on the screen. The containers stay, so one of them can be the anchor. Returns
 * false when it reloads.
 */
export function refreshBandPage(page: string, anchor: HTMLElement): boolean {
  const freshPage = new DOMParser().parseFromString(page, "text/html");
  const regions = [...REGION_IDS, SIZE_CARD_ID].map((id) => ({
    current: document.getElementById(id),
    fresh: freshPage.getElementById(id),
  }));
  if (regions.some(({ current, fresh }) => !current || !fresh)) {
    // The change is saved, so only a reload can show it.
    window.location.reload();
    return false;
  }

  // The regions above the anchor can change their height. The browser's own scroll anchoring would correct the position twice.
  const root = document.documentElement;
  root.style.overflowAnchor = "none";
  const top = anchor.getBoundingClientRect().top;
  for (const { current, fresh } of regions) {
    if (!current || !fresh) continue;
    const keep = current.id === SIZE_CARD_ID && current.dataset.locked === fresh.dataset.locked;
    Object.assign(current.dataset, fresh.dataset);
    if (keep) continue;
    // Astro unmounts islands only on its own navigation. A mounted one would leave its open tooltip on the page.
    for (const island of current.querySelectorAll("astro-island")) {
      island.dispatchEvent(new CustomEvent("astro:unmount"));
    }
    current.replaceChildren(...fresh.childNodes);
    runScripts(current);
  }
  window.scrollBy({ top: anchor.getBoundingClientRect().top - top, behavior: "instant" });

  requestAnimationFrame(() => {
    root.style.overflowAnchor = "";
  });
  return true;
}
