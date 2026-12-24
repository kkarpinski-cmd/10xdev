import type { APIRoute } from "astro";
import { rememberInvite } from "@/lib/invite-cookie";
import { joinBandByInvite } from "@/lib/services/invites";
import { createClient } from "@/lib/supabase";

function invitePath(token: string): string {
  // "", "." and ".." would resolve to a different page than /invite/[token].
  const segment = /^\.{0,2}$/.test(token) ? "unknown" : encodeURIComponent(token);
  return `/invite/${segment}`;
}

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const tokenField = form.get("token");
  const token = typeof tokenField === "string" ? tokenField : "";

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return context.redirect(`${invitePath(token)}?error=${encodeURIComponent("Supabase is not configured")}`);
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    rememberInvite(context.cookies, context.url, token);
    return context.redirect("/auth/signin");
  }

  try {
    const bandId = await joinBandByInvite(supabase, token);
    return context.redirect(bandId ? `/bands/${bandId}` : invitePath(token));
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : "Could not join the band";
    return context.redirect(`${invitePath(token)}?error=${encodeURIComponent(message)}`);
  }
};
