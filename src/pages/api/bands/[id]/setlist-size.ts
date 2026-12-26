import type { APIRoute } from "astro";
import {
  setSetlistSize,
  SETLIST_SIZE_ERROR,
  SETLIST_SIZE_LOCKED_ERROR,
  SETLIST_SIZE_MAX,
  SETLIST_SIZE_MIN,
  SETLIST_SIZE_OWNER_ONLY_ERROR,
} from "@/lib/services/bands";
import { createClient } from "@/lib/supabase";

// Any other message is a raw database error, for example for a malformed band id, so it is only logged.
const SHOWN_ERRORS = new Set([SETLIST_SIZE_ERROR, SETLIST_SIZE_OWNER_ONLY_ERROR, SETLIST_SIZE_LOCKED_ERROR]);

/** Checked here too, because a number too big for a Postgres integer fails before the database rule runs. */
function parseSize(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const size = Number(value);
  return size >= SETLIST_SIZE_MIN && size <= SETLIST_SIZE_MAX ? size : null;
}

export const POST: APIRoute = async (context) => {
  const bandId = context.params.id ?? "";
  const bandPath = `/bands/${encodeURIComponent(bandId)}`;
  const form = await context.request.formData();
  // The form reads the result from the redirect address. Without JavaScript the fragment brings the card on screen.
  const refuse = (message: string) =>
    context.redirect(`${bandPath}?sizeError=${encodeURIComponent(message)}#setlist-size`);

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return refuse("Supabase is not configured");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return context.redirect("/auth/signin");
  }

  const size = parseSize(form.get("size"));
  if (size === null) {
    return refuse(SETLIST_SIZE_ERROR);
  }

  try {
    await setSetlistSize(supabase, bandId, size);
    return context.redirect(`${bandPath}#setlist-size`);
  } catch (error) {
    if (error instanceof Error && SHOWN_ERRORS.has(error.message)) {
      return refuse(error.message);
    }
    // eslint-disable-next-line no-console -- the only trace of an unexpected database error
    console.error("Could not save the setlist size", error);
    return refuse("Could not save the setlist size");
  }
};
