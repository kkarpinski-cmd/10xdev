import { databaseClient, type ServerSupabase } from "@/lib/services/bands";
import { countBandMembers, VOTING_ROUND_ENDED_ERROR } from "@/lib/services/voting-rounds";
import { isUuid } from "@/lib/uuid";
import type { RoundProgress, RoundSong, VotingProgress } from "@/types";

// The same sentences are raised by the database function.
export const RATING_MEMBERS_ONLY_ERROR = "Only band members can rate songs";
export const RATING_SCORE_ERROR = "Rating must be 1–5";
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

/** Members who have rated every song of the round. `null` for someone outside the band and for an ended round. */
export async function countRoundVoters(supabase: ServerSupabase, roundId: string): Promise<number | null> {
  if (!isUuid(roundId)) {
    return null;
  }

  const { data, error } = await databaseClient(supabase).rpc("count_round_voters", { target_round_id: roundId });
  if (error) {
    throw new Error(error.message);
  }
  return data;
}

/** The numbers are extra information, so a failure is only logged and gives `null`. */
export async function countVotes(supabase: ServerSupabase, bandId: string, roundId: string): Promise<VotingProgress> {
  const orNull = (reason: unknown) => {
    // eslint-disable-next-line no-console -- the only trace of an unexpected database error
    console.error("Could not count the votes", reason);
    return null;
  };
  const [votedCount, memberCount] = await Promise.all([
    countRoundVoters(supabase, roundId).catch(orNull),
    countBandMembers(supabase, bandId).catch(orNull),
  ]);
  return { votedCount, memberCount };
}

/** Like `countVotes`, with the signed-in user's own progress. No failure here may take the band page down. */
export async function getRoundProgress(
  supabase: ServerSupabase,
  bandId: string,
  roundId: string,
): Promise<RoundProgress> {
  const [votes, songs] = await Promise.all([
    countVotes(supabase, bandId, roundId),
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
