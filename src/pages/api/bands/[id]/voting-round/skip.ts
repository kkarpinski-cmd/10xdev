import type { APIRoute } from "astro";
import {
  SKIP_ALREADY_VOTED_ERROR,
  SKIP_LAST_VOTER_ERROR,
  SKIP_MEMBERS_ONLY_ERROR,
  SKIP_NOT_IN_BAND_ERROR,
  SKIP_OWNER_ONLY_ERROR,
  skipRoundMember,
} from "@/lib/services/round-members";
import { VOTING_ROUND_ENDED_ERROR } from "@/lib/services/voting-rounds";
import { createClient } from "@/lib/supabase";

// Any other message is a raw database error, so it is only logged.
const SHOWN_ERRORS = new Set([
  SKIP_ALREADY_VOTED_ERROR,
  SKIP_LAST_VOTER_ERROR,
  SKIP_MEMBERS_ONLY_ERROR,
  SKIP_NOT_IN_BAND_ERROR,
  SKIP_OWNER_ONLY_ERROR,
  VOTING_ROUND_ENDED_ERROR,
]);

export const POST: APIRoute = async (context) => {
  const bandId = context.params.id ?? "";
  const bandPath = `/bands/${encodeURIComponent(bandId)}`;
  const form = await context.request.formData();
  const roundId = form.get("roundId");
  const userId = form.get("userId");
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
    await skipRoundMember(
      supabase,
      bandId,
      typeof roundId === "string" ? roundId : "",
      typeof userId === "string" ? userId : "",
    );
    return context.redirect(bandPath);
  } catch (error) {
    if (error instanceof Error && SHOWN_ERRORS.has(error.message)) {
      return refuse(error.message);
    }
    // eslint-disable-next-line no-console -- the only trace of an unexpected database error
    console.error("Could not skip the person", error);
    return refuse("Could not skip this person");
  }
};
