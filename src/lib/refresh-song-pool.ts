const POOL_ID = "song-pool";

/** Replaces the server-rendered pool with the one from `page` and keeps `anchor` at the same height on the screen. */
export async function refreshSongPool(page: Response, anchor: HTMLElement): Promise<void> {
  const html = await page.text().catch(() => "");
  const fresh = new DOMParser().parseFromString(html, "text/html").getElementById(POOL_ID);
  const current = document.getElementById(POOL_ID);
  if (!fresh || !current) {
    // The song is saved, so only a reload can show it.
    window.location.reload();
    return;
  }

  // On a phone the pool is above the form. The browser's own scroll anchoring would correct the position twice.
  const root = document.documentElement;
  root.style.overflowAnchor = "none";
  const top = anchor.getBoundingClientRect().top;
  current.replaceWith(fresh);
  window.scrollBy({ top: anchor.getBoundingClientRect().top - top, behavior: "instant" });

  // Parsed scripts do not run, and a copy runs only when it enters the live page. Astro puts the loader of the
  // remove buttons next to the first of them, so without this a pool that was empty would get dead buttons.
  for (const parsed of fresh.querySelectorAll("script")) {
    const script = document.createElement("script");
    for (const { name, value } of parsed.attributes) script.setAttribute(name, value);
    script.textContent = parsed.textContent;
    parsed.replaceWith(script);
  }

  requestAnimationFrame(() => {
    root.style.overflowAnchor = "";
  });
}
