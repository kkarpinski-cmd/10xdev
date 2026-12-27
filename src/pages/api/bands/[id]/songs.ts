import type { APIRoute } from "astro";
import {
  addSong,
  SONG_ARTIST_ERROR,
  SONG_DUPLICATE_ERROR,
  SONG_MEMBERS_ONLY_ERROR,
  SONG_TITLE_ERROR,
  SONG_URL_ERROR,
} from "@/lib/services/songs";
import { createClient } from "@/lib/supabase";

// Any other message is a raw database error, for example for a malformed band id, so it is only logged.
const SHOWN_ERRORS = new Set([
  SONG_TITLE_ERROR,
  SONG_ARTIST_ERROR,
  SONG_URL_ERROR,
  SONG_DUPLICATE_ERROR,
  SONG_MEMBERS_ONLY_ERROR,
]);

function textField(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

export const POST: APIRoute = async (context) => {
  const bandId = context.params.id ?? "";
  const bandPath = `/bands/${encodeURIComponent(bandId)}`;
  const form = await context.request.formData();
  // The form is above the pool but below the setlist, so the fragment brings the refusal on screen.
  const refuse = (message: string) =>
    context.redirect(`${bandPath}?songError=${encodeURIComponent(message)}#song-form`);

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

  try {
    await addSong(supabase, bandId, {
      title: textField(form, "title"),
      artist: textField(form, "artist"),
      url: textField(form, "url"),
    });
    return context.redirect(bandPath);
  } catch (error) {
    if (error instanceof Error && SHOWN_ERRORS.has(error.message)) {
      return refuse(error.message);
    }
    // eslint-disable-next-line no-console -- the only trace of an unexpected database error
    console.error("Could not add the song", error);
    return refuse("Could not add the song");
  }
};
