import { databaseClient, type ServerSupabase } from "@/lib/services/bands";
import type { InvitedBand } from "@/types";

const INVITE_TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isInviteToken(value: string): boolean {
  return INVITE_TOKEN_PATTERN.test(value);
}

export async function getBandInviteToken(supabase: ServerSupabase, bandId: string): Promise<string | null> {
  const { data, error } = await databaseClient(supabase)
    .from("band_invites")
    .select("token")
    .eq("band_id", bandId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  return data ? data.token : null;
}

export async function rotateBandInvite(supabase: ServerSupabase, bandId: string): Promise<string> {
  const { data, error } = await databaseClient(supabase).rpc("rotate_band_invite", { target_band_id: bandId });
  if (error) {
    throw new Error(error.message);
  }
  return data;
}

export async function getInvitedBand(supabase: ServerSupabase, token: string): Promise<InvitedBand | null> {
  if (!isInviteToken(token)) {
    return null;
  }

  const { data, error } = await databaseClient(supabase).rpc("get_invited_band", { invite_token: token }).maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  return data ? { id: data.band_id, name: data.band_name } : null;
}

export async function joinBandByInvite(supabase: ServerSupabase, token: string): Promise<string | null> {
  if (!isInviteToken(token)) {
    return null;
  }

  const { data, error } = await databaseClient(supabase).rpc("join_band_by_invite", { invite_token: token });
  if (error) {
    throw new Error(error.message);
  }
  return data;
}
