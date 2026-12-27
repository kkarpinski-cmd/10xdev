import type { APIRoute } from "astro";
import {
  countVotes,
  rateSong,
  RATING_MEMBERS_ONLY_ERROR,
  RATING_SCORE_ERROR,
  RATING_SKIPPED_ERROR,
  RATING_SONG_NOT_IN_ROUND_ERROR,
} from "@/lib/services/song-ratings";
import { VOTING_ROUND_ENDED_ERROR } from "@/lib/services/voting-rounds";
import { createClient } from "@/lib/supabase";

// Any other message is a raw database error, so it is only logged.
const REFUSAL_STATUS = new Map([
  [RATING_MEMBERS_ONLY_ERROR, 400],
  [RATING_SCORE_ERROR, 400],
  [RATING_SKIPPED_ERROR, 400],
  [RATING_SONG_NOT_IN_ROUND_ERROR, 400],
  [VOTING_ROUND_ENDED_ERROR, 409],
]);

const SCORE_PATTERN = /^[1-5]$/;

function textField(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

/** Answers with JSON instead of a redirect: the rating screen stays open and needs only the result. */
export const POST: APIRoute = async (context) => {
  const bandId = context.params.id ?? "";
  const refuse = (status: number, error: string) => Response.json({ error }, { status });

  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) {
    return refuse(500, "Supabase is not configured");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return refuse(401, "Sign in to rate songs");
  }

  let roundId: string;
  let setlistReady: boolean;
  try {
    const form = await context.request.formData();
    const score = textField(form, "score");
    // The database would round 2.5 instead of refusing it.
    if (!SCORE_PATTERN.test(score)) {
      return refuse(400, RATING_SCORE_ERROR);
    }
    roundId = textField(form, "roundId");
    setlistReady = await rateSong(supabase, bandId, roundId, textField(form, "songId"), Number(score));
  } catch (error) {
    const status = error instanceof Error ? REFUSAL_STATUS.get(error.message) : undefined;
    if (error instanceof Error && status !== undefined) {
      return refuse(status, error.message);
    }
    // eslint-disable-next-line no-console -- the only trace of an unexpected database error
    console.error("Could not save the rating", error);
    return refuse(500, "Could not save the rating");
  }

  // The ended round has no votes left to count.
  const votes = setlistReady ? { votedCount: null, memberCount: null } : await countVotes(supabase, roundId);
  return Response.json({ ...votes, setlistReady });
};
