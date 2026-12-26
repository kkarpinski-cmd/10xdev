import { databaseClient, type ServerSupabase } from "@/lib/services/bands";
import { isUuid } from "@/lib/uuid";
import type { Song } from "@/types";

// The same sentences are raised by the database functions.
export const SONG_TITLE_ERROR = "Title must be 1–200 characters";
export const SONG_ARTIST_ERROR = "Artist must be 1–200 characters";
export const SONG_URL_ERROR = "Link must be an http:// or https:// address without spaces, up to 2048 characters";
export const SONG_DUPLICATE_ERROR = "This song is already in the pool";
export const SONG_MEMBERS_ONLY_ERROR = "Only band members can add songs";
export const SONG_REMOVE_ERROR = "You can only remove songs you added";
export const SONG_IN_ROUND_ERROR = "This song is in the voting round. You can remove it when the round ends";

/** Newest first. `userId` is the signed-in user; the author's id is not returned. */
export async function listSongs(supabase: ServerSupabase, bandId: string, userId: string): Promise<Song[]> {
  const { data, error } = await databaseClient(supabase)
    .from("songs")
    .select("id, title, artist, url, added_by, created_at, voting_round_songs(song_id)")
    .eq("band_id", bandId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return data.map((row) => ({
    id: row.id,
    title: row.title,
    artist: row.artist,
    url: row.url,
    createdAt: new Date(row.created_at).toISOString(),
    addedByMe: row.added_by === userId,
    inRound: row.voting_round_songs.length > 0,
  }));
}

export async function addSong(
  supabase: ServerSupabase,
  bandId: string,
  input: { title: string; artist: string; url: string },
): Promise<string> {
  const { data, error } = await databaseClient(supabase).rpc("add_song_to_pool", {
    target_band_id: bandId,
    song_title: input.title,
    song_artist: input.artist,
    song_url: input.url,
  });
  if (error) {
    throw new Error(error.message);
  }
  return data;
}

export async function removeSong(supabase: ServerSupabase, bandId: string, songId: string): Promise<void> {
  if (!isUuid(songId)) {
    throw new Error(SONG_REMOVE_ERROR);
  }

  const { error } = await databaseClient(supabase).rpc("remove_song_from_pool", {
    target_band_id: bandId,
    target_song_id: songId,
  });
  if (error) {
    throw new Error(error.message);
  }
}
