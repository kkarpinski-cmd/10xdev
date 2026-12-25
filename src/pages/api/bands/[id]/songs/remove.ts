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
    return context.redirect(`${bandPath}?songError=${encodeURIComponent("Supabase is not configured")}`);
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
    // Any other message is a raw database error, for example for a malformed band id, and stays on the server.
    const message =
      error instanceof Error && error.message === SONG_REMOVE_ERROR ? error.message : "Could not remove the song";
    return context.redirect(`${bandPath}?songError=${encodeURIComponent(message)}`);
  }
};
