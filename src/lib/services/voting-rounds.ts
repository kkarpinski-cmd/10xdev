import { databaseClient, type ServerSupabase } from "@/lib/services/bands";
import { isUuid } from "@/lib/uuid";
import type { BandVotingRound, VotingRound } from "@/types";

export const VOTING_ROUND_MIN_SONGS = 2;
export const VOTING_ROUND_MIN_MEMBERS = 2;

// The same sentences are raised by the database functions.
export const VOTING_ROUND_START_OWNER_ONLY_ERROR = "Only the owner can start a voting round";
export const VOTING_ROUND_ALREADY_ON_ERROR = "A voting round is already on";
export const VOTING_ROUND_NOT_READY_ERROR = "To start, the pool needs at least 2 songs and the band at least 2 people";
export const VOTING_ROUND_CANCEL_OWNER_ONLY_ERROR = "Only the owner can cancel the voting round";
export const VOTING_ROUND_ENDED_ERROR = "This voting round has already ended";

/** Stands next to the start of a round when the band is ready, in place of `VOTING_ROUND_NOT_READY_ERROR`. */
export const VOTING_ROUND_READY_HINT = "Draw up to 10 random songs from the pool for the band to rate";

/** The running round, or `null` when there is none. */
export async function getVotingRound(supabase: ServerSupabase, bandId: string): Promise<VotingRound | null> {
  const { data, error } = await databaseClient(supabase)
    .from("voting_rounds")
    .select("id, song_count, started_at")
    .eq("band_id", bandId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  return data ? { id: data.id, songCount: data.song_count, startedAt: new Date(data.started_at).toISOString() } : null;
}

/** The running rounds of the signed-in user's bands, the oldest first. */
export async function listRoundsInVoting(supabase: ServerSupabase): Promise<BandVotingRound[]> {
  const { data, error } = await databaseClient(supabase)
    .from("voting_rounds")
    .select("id, band_id, song_count, started_at")
    .order("started_at")
    .order("id");
  if (error) {
    throw new Error(error.message);
  }
  return data.map((row) => ({
    id: row.id,
    bandId: row.band_id,
    songCount: row.song_count,
    startedAt: new Date(row.started_at).toISOString(),
  }));
}

/** `null` for someone outside the band. */
export async function countBandMembers(supabase: ServerSupabase, bandId: string): Promise<number | null> {
  const { data, error } = await databaseClient(supabase).rpc("count_band_members", { target_band_id: bandId });
  if (error) {
    throw new Error(error.message);
  }
  return data;
}

export async function startVotingRound(supabase: ServerSupabase, bandId: string): Promise<string> {
  const { data, error } = await databaseClient(supabase).rpc("start_voting_round", { target_band_id: bandId });
  if (error) {
    throw new Error(error.message);
  }
  return data;
}

export async function cancelVotingRound(supabase: ServerSupabase, bandId: string, roundId: string): Promise<void> {
  if (!isUuid(roundId)) {
    throw new Error(VOTING_ROUND_ENDED_ERROR);
  }

  const { error } = await databaseClient(supabase).rpc("cancel_voting_round", {
    target_band_id: bandId,
    target_round_id: roundId,
  });
  if (error) {
    throw new Error(error.message);
  }
}
