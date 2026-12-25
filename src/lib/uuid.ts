const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Postgres rejects any other id with an error instead of finding nothing. */
export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}
