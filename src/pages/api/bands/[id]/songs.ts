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

// Any other message is a raw database error, for example for a malformed band id, and stays on the server.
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

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return context.redirect(`${bandPath}?songError=${encodeURIComponent("Supabase is not configured")}`);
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
    const message =
      error instanceof Error && SHOWN_ERRORS.has(error.message) ? error.message : "Could not add the song";
    return context.redirect(`${bandPath}?songError=${encodeURIComponent(message)}`);
  }
};
