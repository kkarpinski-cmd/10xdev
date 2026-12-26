import type { APIRoute } from "astro";
import { RETURN_MEMBERS_ONLY_ERROR, returnToRound } from "@/lib/services/round-members";
import { VOTING_ROUND_ENDED_ERROR } from "@/lib/services/voting-rounds";
import { createClient } from "@/lib/supabase";

// Any other message is a raw database error, so it is only logged.
const SHOWN_ERRORS = new Set([RETURN_MEMBERS_ONLY_ERROR, VOTING_ROUND_ENDED_ERROR]);

export const POST: APIRoute = async (context) => {
  const bandId = context.params.id ?? "";
  const bandPath = `/bands/${encodeURIComponent(bandId)}`;
  const form = await context.request.formData();
  const roundId = form.get("roundId");
  const refuse = (message: string) => context.redirect(`${bandPath}?roundError=${encodeURIComponent(message)}`);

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
    await returnToRound(supabase, bandId, typeof roundId === "string" ? roundId : "");
    // The rating page has the same button, and there the person wants to rate next.
    return context.redirect(form.get("from") === "rate" ? `${bandPath}/rate` : bandPath);
  } catch (error) {
    if (error instanceof Error && SHOWN_ERRORS.has(error.message)) {
      return refuse(error.message);
    }
    // eslint-disable-next-line no-console -- the only trace of an unexpected database error
    console.error("Could not return to the round", error);
    return refuse("Could not return to the voting round");
  }
};
