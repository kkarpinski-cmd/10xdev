import type { APIRoute } from "astro";
import { inviteTokenFromPath, rememberInvite } from "@/lib/invite-cookie";
import { namePagePath, safeNextPath } from "@/lib/next-path";
import { NAME_ERROR, setMyName } from "@/lib/services/profiles";
import { createClient } from "@/lib/supabase";

export const POST: APIRoute = async (context) => {
  const form = await context.request.formData();
  const name = form.get("name");
  const next = safeNextPath(form.get("next"));
  const refuse = (message: string) => context.redirect(namePagePath(next, message));

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return refuse("Supabase is not configured");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    rememberInvite(context.cookies, context.url, inviteTokenFromPath(next));
    return context.redirect("/auth/signin");
  }

  try {
    await setMyName(supabase, typeof name === "string" ? name : "");
    return context.redirect(next);
  } catch (error) {
    if (error instanceof Error && error.message === NAME_ERROR) {
      return refuse(NAME_ERROR);
    }
    // eslint-disable-next-line no-console -- the only trace of an unexpected database error
    console.error("Could not save the name", error);
    return refuse("Could not save your name");
  }
};
