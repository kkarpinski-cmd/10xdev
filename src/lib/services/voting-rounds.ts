import { databaseClient, type ServerSupabase } from "@/lib/services/bands";
import { isUuid } from "@/lib/uuid";
import type { VotingRound } from "@/types";

export const VOTING_ROUND_MIN_SONGS = 2;
export const VOTING_ROUND_MIN_MEMBERS = 2;

// The same sentences are raised by the database functions.
export const VOTING_ROUND_START_OWNER_ONLY_ERROR = "Only the owner can start a voting round";
export const VOTING_ROUND_ALREADY_ON_ERROR = "A voting round is already on";
export const VOTING_ROUND_NOT_READY_ERROR = "To start, the pool needs at least 2 songs and the band at least 2 people";
export const VOTING_ROUND_CANCEL_OWNER_ONLY_ERROR = "Only the owner can cancel the voting round";
export const VOTING_ROUND_ENDED_ERROR = "This voting round has already ended";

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

/** The signed-in user's bands with a running round. */
export async function listBandIdsInVoting(supabase: ServerSupabase): Promise<Set<string>> {
  const { data, error } = await databaseClient(supabase).from("voting_rounds").select("band_id");
  if (error) {
    throw new Error(error.message);
  }
  return new Set(data.map((row) => row.band_id));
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
