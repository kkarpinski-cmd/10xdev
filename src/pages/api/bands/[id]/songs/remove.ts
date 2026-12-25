import type { APIRoute } from "astro";
import { removeSong, SONG_REMOVE_ERROR } from "@/lib/services/songs";
import { createClient } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const bandId = context.params.id ?? "";
  const bandPath = `/bands/${encodeURIComponent(bandId)}`;
  const form = await context.request.formData();
  const songId = form.get("songId");

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return context.redirect(`${bandPath}?removeError=${encodeURIComponent("Supabase is not configured")}`);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return context.redirect("/auth/signin");
  }

  try {
    await removeSong(supabase, bandId, typeof songId === "string" ? songId : "");
    return context.redirect(bandPath);
  } catch (error) {
    if (error instanceof Error && error.message === SONG_REMOVE_ERROR) {
      return context.redirect(`${bandPath}?removeError=${encodeURIComponent(error.message)}`);
    }
    // Any other message is a raw database error, for example for a malformed band id, so it is only logged.
    // eslint-disable-next-line no-console -- the only trace of an unexpected database error
    console.error("Could not remove the song", error);
    return context.redirect(`${bandPath}?removeError=${encodeURIComponent("Could not remove the song")}`);
  }
};
