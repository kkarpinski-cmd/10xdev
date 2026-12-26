import { databaseClient, type ServerSupabase } from "@/lib/services/bands";
import { listRoundMembers } from "@/lib/services/round-members";
import { VOTING_ROUND_ENDED_ERROR } from "@/lib/services/voting-rounds";
import { isUuid } from "@/lib/uuid";
import type { RoundProgress, RoundSong, VotingProgress } from "@/types";

// The same sentences are raised by the database function.
export const RATING_MEMBERS_ONLY_ERROR = "Only band members can rate songs";
export const RATING_SCORE_ERROR = "Rating must be 1–5";
export const RATING_SKIPPED_ERROR = "You are not voting in this round";
export const RATING_SONG_NOT_IN_ROUND_ERROR = "This song is not in the voting round";

/** In the user's own order, the same on every read. Empty for someone outside the band and for an ended round. */
export async function listRoundSongs(supabase: ServerSupabase, roundId: string): Promise<RoundSong[]> {
  if (!isUuid(roundId)) {
    return [];
  }

  const { data, error } = await databaseClient(supabase).rpc("list_round_songs", { target_round_id: roundId });
  if (error) {
    throw new Error(error.message);
  }
  return data.map((row) => ({
    id: row.id,
    title: row.title,
    artist: row.artist,
    url: row.url,
    myRating: row.my_rating,
  }));
}

/** Adds the signed-in user's rating of the song or replaces the earlier one. */
export async function rateSong(
  supabase: ServerSupabase,
  bandId: string,
  roundId: string,
  songId: string,
  score: number,
): Promise<void> {
  if (!isUuid(bandId)) {
    throw new Error(RATING_MEMBERS_ONLY_ERROR);
  }
  if (!isUuid(roundId)) {
    throw new Error(VOTING_ROUND_ENDED_ERROR);
  }
  if (!isUuid(songId)) {
    throw new Error(RATING_SONG_NOT_IN_ROUND_ERROR);
  }

  const { error } = await databaseClient(supabase).rpc("rate_song", {
    target_band_id: bandId,
    target_round_id: roundId,
    target_song_id: songId,
    new_score: score,
  });
  if (error) {
    throw new Error(error.message);
  }
}

/** The numbers are extra information, so a failure is only logged and gives `null`. */
export async function countVotes(supabase: ServerSupabase, roundId: string): Promise<VotingProgress> {
  const members = await listRoundMembers(supabase, roundId).catch((reason: unknown) => {
    // eslint-disable-next-line no-console -- the only trace of an unexpected database error
    console.error("Could not count the votes", reason);
    return [];
  });
  // The person asking is in the band, so an empty list means a failure or a round that has just ended.
  if (members.length === 0) return { votedCount: null, memberCount: null };
  return {
    votedCount: members.filter((member) => member.status === "voted").length,
    memberCount: members.filter((member) => member.status !== "skipped").length,
  };
}

/** Like `countVotes`, with the signed-in user's own progress. No failure here may take the band page down. */
export async function getRoundProgress(supabase: ServerSupabase, roundId: string): Promise<RoundProgress> {
  const [votes, songs] = await Promise.all([
    countVotes(supabase, roundId),
    listRoundSongs(supabase, roundId).catch((reason: unknown) => {
      // eslint-disable-next-line no-console -- the only trace of an unexpected database error
      console.error("Could not read the user's ratings", reason);
      return [];
    }),
  ]);
  const left = songs.filter((song) => song.myRating === null).length;
  // A round that ended between the queries has no songs either.
  return { ...votes, myRatings: songs.length > 0 ? { rated: songs.length - left, left } : null };
}
