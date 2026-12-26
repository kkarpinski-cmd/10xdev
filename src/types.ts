export type BandRole = "owner" | "member";

export interface Band {
  id: string;
  name: string;
  createdAt: string;
}

export interface InvitedBand {
  id: string;
  name: string;
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  url: string;
  createdAt: string;
  addedByMe: boolean;
  /** Drawn for the running round. The whole band may know. */
  inRound: boolean;
}

/** A song of the running round, as the signed-in user sees it. */
export interface RoundSong {
  id: string;
  title: string;
  artist: string;
  url: string;
  /** 1–5, or `null` when the user has not rated the song yet. */
  myRating: number | null;
}

/** How many people finished rating, out of how many in the band. `null` when the number is unknown. */
export interface VotingProgress {
  votedCount: number | null;
  memberCount: number | null;
}

export interface VotingRound {
  id: string;
  songCount: number;
  startedAt: string;
}
