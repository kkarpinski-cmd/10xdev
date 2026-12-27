import type { SupabaseClient } from "@supabase/supabase-js";
import type { createClient } from "@/lib/supabase";
import type { Band, BandRole, RoundMemberStatus } from "@/types";

export const BAND_NAME_ERROR = "Band name must be 1–80 characters";
export const SETLIST_SIZE_MIN = 1;
export const SETLIST_SIZE_MAX = 10;
export const SETLIST_SIZE_ERROR = "Setlist size must be 1–10 songs";
export const SETLIST_SIZE_OWNER_ONLY_ERROR = "Only the owner can change the setlist size";
export const SETLIST_SIZE_LOCKED_ERROR = "Setlist size cannot change during a voting round";

interface Database {
  public: {
    Tables: {
      profiles: {
        Row: { user_id: string; name: string };
        Insert: { user_id: string; name: string };
        Update: { user_id?: string; name?: string };
        Relationships: [];
      };
      bands: {
        Row: {
          id: string;
          name: string;
          created_at: string;
          setlist_size: number;
        };
        Insert: {
          id?: string;
          name: string;
          created_at?: string;
          setlist_size?: number;
        };
        Update: {
          id?: string;
          name?: string;
          created_at?: string;
          setlist_size?: number;
        };
        Relationships: [];
      };
      band_members: {
        Row: {
          band_id: string;
          user_id: string;
          role: string;
          created_at: string;
        };
        Insert: {
          band_id: string;
          user_id: string;
          role: string;
          created_at?: string;
        };
        Update: {
          band_id?: string;
          user_id?: string;
          role?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "band_members_band_id_fkey";
            columns: ["band_id"];
            isOneToOne: false;
            referencedRelation: "bands";
            referencedColumns: ["id"];
          },
        ];
      };
      band_invites: {
        Row: {
          band_id: string;
          token: string;
          created_at: string;
        };
        Insert: {
          band_id: string;
          token?: string;
          created_at?: string;
        };
        Update: {
          band_id?: string;
          token?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "band_invites_band_id_fkey";
            columns: ["band_id"];
            isOneToOne: true;
            referencedRelation: "bands";
            referencedColumns: ["id"];
          },
        ];
      };
      songs: {
        Row: {
          id: string;
          band_id: string;
          title: string;
          artist: string;
          url: string;
          added_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          band_id: string;
          title: string;
          artist: string;
          url: string;
          added_by: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          band_id?: string;
          title?: string;
          artist?: string;
          url?: string;
          added_by?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "songs_band_id_fkey";
            columns: ["band_id"];
            isOneToOne: false;
            referencedRelation: "bands";
            referencedColumns: ["id"];
          },
        ];
      };
      voting_rounds: {
        Row: {
          id: string;
          band_id: string;
          song_count: number;
          started_at: string;
        };
        Insert: {
          id?: string;
          band_id: string;
          song_count: number;
          started_at?: string;
        };
        Update: {
          id?: string;
          band_id?: string;
          song_count?: number;
          started_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "voting_rounds_band_id_fkey";
            columns: ["band_id"];
            isOneToOne: true;
            referencedRelation: "bands";
            referencedColumns: ["id"];
          },
        ];
      };
      voting_round_songs: {
        Row: { round_id: string; song_id: string };
        Insert: { round_id: string; song_id: string };
        Update: { round_id?: string; song_id?: string };
        Relationships: [
          {
            foreignKeyName: "voting_round_songs_song_id_fkey";
            columns: ["song_id"];
            isOneToOne: false;
            referencedRelation: "songs";
            referencedColumns: ["id"];
          },
        ];
      };
      song_ratings: {
        Row: { round_id: string; song_id: string; user_id: string; score: number };
        Insert: { round_id: string; song_id: string; user_id: string; score: number };
        Update: { round_id?: string; song_id?: string; user_id?: string; score?: number };
        Relationships: [
          {
            foreignKeyName: "song_ratings_round_song_fkey";
            columns: ["round_id", "song_id"];
            isOneToOne: false;
            referencedRelation: "voting_round_songs";
            referencedColumns: ["round_id", "song_id"];
          },
        ];
      };
      setlists: {
        Row: { band_id: string; created_at: string };
        Insert: { band_id: string; created_at?: string };
        Update: { band_id?: string; created_at?: string };
        Relationships: [
          {
            foreignKeyName: "setlists_band_id_fkey";
            columns: ["band_id"];
            isOneToOne: true;
            referencedRelation: "bands";
            referencedColumns: ["id"];
          },
        ];
      };
      setlist_songs: {
        Row: { band_id: string; position: number; title: string; artist: string; url: string };
        Insert: { band_id: string; position: number; title: string; artist: string; url: string };
        Update: { band_id?: string; position?: number; title?: string; artist?: string; url?: string };
        Relationships: [
          {
            foreignKeyName: "setlist_songs_band_id_fkey";
            columns: ["band_id"];
            isOneToOne: false;
            referencedRelation: "setlists";
            referencedColumns: ["band_id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      set_my_name: {
        Args: { new_name: string };
        Returns: undefined;
      };
      create_band: {
        Args: { band_name: string };
        Returns: string;
      };
      rotate_band_invite: {
        Args: { target_band_id: string };
        Returns: string;
      };
      get_invited_band: {
        Args: { invite_token: string };
        Returns: { band_id: string; band_name: string }[];
      };
      join_band_by_invite: {
        Args: { invite_token: string };
        Returns: string | null;
      };
      add_song_to_pool: {
        Args: { target_band_id: string; song_title: string; song_artist: string; song_url: string };
        Returns: string;
      };
      remove_song_from_pool: {
        Args: { target_band_id: string; target_song_id: string };
        Returns: undefined;
      };
      set_setlist_size: {
        Args: { target_band_id: string; new_size: number };
        Returns: undefined;
      };
      start_voting_round: {
        Args: { target_band_id: string };
        Returns: string;
      };
      cancel_voting_round: {
        Args: { target_band_id: string; target_round_id: string };
        Returns: undefined;
      };
      count_band_members: {
        Args: { target_band_id: string };
        Returns: number | null;
      };
      list_round_songs: {
        Args: { target_round_id: string };
        Returns: { id: string; title: string; artist: string; url: string; my_rating: number | null }[];
      };
      rate_song: {
        Args: { target_band_id: string; target_round_id: string; target_song_id: string; new_score: number };
        Returns: boolean;
      };
      skip_round_member: {
        Args: { target_band_id: string; target_round_id: string; target_user_id: string };
        Returns: undefined;
      };
      return_to_round: {
        Args: { target_band_id: string; target_round_id: string };
        Returns: undefined;
      };
      list_round_members: {
        Args: { target_round_id: string };
        Returns: {
          user_id: string;
          name: string | null;
          role: BandRole;
          status: RoundMemberStatus;
          is_me: boolean;
        }[];
      };
    };
  };
}

export type ServerSupabase = NonNullable<ReturnType<typeof createClient>>;

export function databaseClient(supabase: ServerSupabase): SupabaseClient<Database> {
  return supabase as SupabaseClient<Database>;
}

export async function createBand(supabase: ServerSupabase, bandName: string): Promise<string> {
  const { data, error } = await databaseClient(supabase).rpc("create_band", { band_name: bandName });
  if (error) {
    throw new Error(error.message);
  }
  return data;
}

export async function setSetlistSize(supabase: ServerSupabase, bandId: string, size: number): Promise<void> {
  const { error } = await databaseClient(supabase).rpc("set_setlist_size", { target_band_id: bandId, new_size: size });
  if (error) {
    throw new Error(error.message);
  }
}

function isBandRole(role: string): role is BandRole {
  return role === "owner" || role === "member";
}

export async function getMyBand(
  supabase: ServerSupabase,
  bandId: string,
): Promise<(Band & { role: BandRole; setlistSize: number }) | null> {
  const client = databaseClient(supabase);

  const { data: band, error: bandError } = await client
    .from("bands")
    .select("id, name, created_at, setlist_size")
    .eq("id", bandId)
    .maybeSingle();

  if (bandError) {
    throw new Error(bandError.message);
  }
  if (!band) {
    return null;
  }

  const { data: membership, error: membershipError } = await client
    .from("band_members")
    .select("role")
    .eq("band_id", bandId)
    .maybeSingle();

  if (membershipError) {
    throw new Error(membershipError.message);
  }
  if (!membership || !isBandRole(membership.role)) {
    return null;
  }

  const createdAt = new Date(band.created_at);
  if (Number.isNaN(createdAt.getTime())) {
    return null;
  }

  return {
    id: band.id,
    name: band.name,
    createdAt: createdAt.toISOString(),
    role: membership.role,
    setlistSize: band.setlist_size,
  };
}

export async function listMyBands(supabase: ServerSupabase): Promise<(Band & { role: BandRole })[]> {
  const { data, error } = await databaseClient(supabase)
    .from("band_members")
    .select("role, bands(id, name, created_at)");

  if (error) {
    throw new Error(error.message);
  }

  const bands: (Band & { role: BandRole })[] = [];
  for (const row of data) {
    const band = row.bands;
    if (!isBandRole(row.role)) {
      continue;
    }

    const createdAt = new Date(band.created_at);
    if (Number.isNaN(createdAt.getTime())) {
      continue;
    }

    bands.push({
      id: band.id,
      name: band.name,
      createdAt: createdAt.toISOString(),
      role: row.role,
    });
  }

  bands.sort((left, right) => {
    if (left.createdAt < right.createdAt) {
      return -1;
    }
    if (left.createdAt > right.createdAt) {
      return 1;
    }
    if (left.id < right.id) {
      return -1;
    }
    if (left.id > right.id) {
      return 1;
    }
    return 0;
  });

  return bands;
}
