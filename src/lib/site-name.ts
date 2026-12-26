/** The host of a song link, readable for any link length. `null` for an address that the database accepts but `URL` cannot parse. */
export function siteName(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}
