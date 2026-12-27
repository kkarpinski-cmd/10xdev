import { databaseClient, type ServerSupabase } from "@/lib/services/bands";
import type { Setlist } from "@/types";

/** The setlist of the band's last finished round, or `null` before the first one and for someone outside the band. */
export async function getSetlist(supabase: ServerSupabase, bandId: string): Promise<Setlist | null> {
  // One query, so the songs of two setlists cannot mix.
  const { data, error } = await databaseClient(supabase)
    .from("setlists")
    .select("created_at, setlist_songs(position, title, artist, url)")
    .eq("band_id", bandId)
    .order("position", { referencedTable: "setlist_songs" })
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  if (!data) {
    return null;
  }
  return {
    createdAt: new Date(data.created_at).toISOString(),
    songs: data.setlist_songs.map(({ title, artist, url }) => ({ title, artist, url })),
  };
}

/** The signed-in user's bands with a setlist. */
export async function listBandIdsWithSetlist(supabase: ServerSupabase): Promise<Set<string>> {
  const { data, error } = await databaseClient(supabase).from("setlists").select("band_id");
  if (error) {
    throw new Error(error.message);
  }
  return new Set(data.map((row) => row.band_id));
}
