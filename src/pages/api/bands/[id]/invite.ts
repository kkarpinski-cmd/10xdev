import type { APIRoute } from "astro";
import { rotateBandInvite } from "@/lib/services/invites";
import { createClient } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const bandId = context.params.id ?? "";
  const bandPath = `/bands/${encodeURIComponent(bandId)}`;

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return context.redirect(`${bandPath}?error=${encodeURIComponent("Supabase is not configured")}`);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return context.redirect("/auth/signin");
  }

  try {
    await rotateBandInvite(supabase, bandId);
    return context.redirect(bandPath);
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "Could not create the invite link";
    return context.redirect(`${bandPath}?error=${encodeURIComponent(message)}`);
  }
};
