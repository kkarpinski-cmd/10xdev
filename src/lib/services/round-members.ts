import { databaseClient, type ServerSupabase } from "@/lib/services/bands";
import { VOTING_ROUND_ENDED_ERROR } from "@/lib/services/voting-rounds";
import { isUuid } from "@/lib/uuid";
import type { RoundMember } from "@/types";

// The same sentences are raised by the database functions.
export const SKIP_MEMBERS_ONLY_ERROR = "Only band members can skip a voting round";
export const SKIP_OWNER_ONLY_ERROR = "Only the owner can skip someone else";
export const SKIP_NOT_IN_BAND_ERROR = "This person is not in the band";
export const SKIP_ALREADY_VOTED_ERROR = "This person has already voted";
export const SKIP_LAST_VOTER_ERROR = "Someone has to vote in this round";
export const RETURN_MEMBERS_ONLY_ERROR = "Only band members can vote in this round";

/** The whole band, the owner first. Empty for someone outside the band and for an ended round. */
export async function listRoundMembers(supabase: ServerSupabase, roundId: string): Promise<RoundMember[]> {
  if (!isUuid(roundId)) {
    return [];
  }

  const { data, error } = await databaseClient(supabase).rpc("list_round_members", { target_round_id: roundId });
  if (error) {
    throw new Error(error.message);
  }
  return data.map((row) => ({
    id: row.user_id,
    name: row.name,
    role: row.role,
    status: row.status,
    isMe: row.is_me,
  }));
}

/** Anyone can skip themselves, and the owner anyone who has not finished. It lasts until the round ends. */
export async function skipRoundMember(
  supabase: ServerSupabase,
  bandId: string,
  roundId: string,
  userId: string,
): Promise<void> {
  if (!isUuid(bandId)) {
    throw new Error(SKIP_MEMBERS_ONLY_ERROR);
  }
  if (!isUuid(roundId)) {
    throw new Error(VOTING_ROUND_ENDED_ERROR);
  }
  if (!isUuid(userId)) {
    throw new Error(SKIP_NOT_IN_BAND_ERROR);
  }

  const { error } = await databaseClient(supabase).rpc("skip_round_member", {
    target_band_id: bandId,
    target_round_id: roundId,
    target_user_id: userId,
  });
  if (error) {
    throw new Error(error.message);
  }
}

/** Brings the signed-in user back, with the ratings they gave before. */
export async function returnToRound(supabase: ServerSupabase, bandId: string, roundId: string): Promise<void> {
  if (!isUuid(bandId)) {
    throw new Error(RETURN_MEMBERS_ONLY_ERROR);
  }
  if (!isUuid(roundId)) {
    throw new Error(VOTING_ROUND_ENDED_ERROR);
  }

  const { error } = await databaseClient(supabase).rpc("return_to_round", {
    target_band_id: bandId,
    target_round_id: roundId,
  });
  if (error) {
    throw new Error(error.message);
  }
}
