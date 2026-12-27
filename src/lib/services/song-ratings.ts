import { databaseClient, type ServerSupabase } from "@/lib/services/bands";
import { listRoundMembers } from "@/lib/services/round-members";
import { VOTING_ROUND_ENDED_ERROR } from "@/lib/services/voting-rounds";
import { isUuid } from "@/lib/uuid";
import type { RoundMember, RoundProgress, RoundSong, VotingProgress } from "@/types";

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

/** Adds the signed-in user's rating of the song or replaces the earlier one. True when it ended the round. */
export async function rateSong(
  supabase: ServerSupabase,
  bandId: string,
  roundId: string,
  songId: string,
  score: number,
): Promise<boolean> {
  if (!isUuid(bandId)) {
    throw new Error(RATING_MEMBERS_ONLY_ERROR);
  }
  if (!isUuid(roundId)) {
    throw new Error(VOTING_ROUND_ENDED_ERROR);
  }
  if (!isUuid(songId)) {
    throw new Error(RATING_SONG_NOT_IN_ROUND_ERROR);
  }

  const { data, error } = await databaseClient(supabase).rpc("rate_song", {
    target_band_id: bandId,
    target_round_id: roundId,
    target_song_id: songId,
    new_score: score,
  });
  if (error) {
    throw new Error(error.message);
  }
  return data;
}

/** The list is extra information on every page, so a failure is only logged and gives an empty one. */
export async function loadRoundMembers(supabase: ServerSupabase, roundId: string): Promise<RoundMember[]> {
  return listRoundMembers(supabase, roundId).catch((reason: unknown) => {
    // eslint-disable-next-line no-console -- the only trace of an unexpected database error
    console.error("Could not list the people in the round", reason);
    return [];
  });
}

export function votesOf(members: RoundMember[]): VotingProgress {
  // The person asking is in the band, so an empty list means a failure or a round that has just ended.
  if (members.length === 0) return { votedCount: null, memberCount: null };
  return {
    votedCount: members.filter((member) => member.status === "voted").length,
    memberCount: members.filter((member) => member.status !== "skipped").length,
  };
}

export async function countVotes(supabase: ServerSupabase, roundId: string): Promise<VotingProgress> {
  return votesOf(await loadRoundMembers(supabase, roundId));
}

/** The people in the round and the signed-in user's own progress. No failure here may take the band page down. */
export async function getRoundProgress(supabase: ServerSupabase, roundId: string): Promise<RoundProgress> {
  const [members, songs] = await Promise.all([
    loadRoundMembers(supabase, roundId),
    listRoundSongs(supabase, roundId).catch((reason: unknown) => {
      // eslint-disable-next-line no-console -- the only trace of an unexpected database error
      console.error("Could not read the user's ratings", reason);
      return [];
    }),
  ]);
  const left = songs.filter((song) => song.myRating === null).length;
  // A round that ended between the queries has no songs either.
  return { ...votesOf(members), members, myRatings: songs.length > 0 ? { rated: songs.length - left, left } : null };
}
