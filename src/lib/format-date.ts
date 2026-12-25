const dateFormat = new Intl.DateTimeFormat("en", { year: "numeric", month: "short", day: "numeric" });

/** Month, day and year of an ISO date, e.g. "Oct 19, 2026". */
export function formatDate(isoDate: string): string {
  return dateFormat.format(new Date(isoDate));
}
