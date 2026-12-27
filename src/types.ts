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

/** `voted` rated every song, `skipped` does not vote in this round. */
export type RoundMemberStatus = "voted" | "waiting" | "skipped";

/** A person of the band during a round. Never carries their ratings. */
export interface RoundMember {
  id: string;
  /** `null` for an account that has not given a name yet. */
  name: string | null;
  role: BandRole;
  status: RoundMemberStatus;
  isMe: boolean;
}

/** How many people finished rating, out of how many vote in the round. `null` when the number is unknown. */
export interface VotingProgress {
  votedCount: number | null;
  memberCount: number | null;
}

/** What the band page shows about a running round. Of the ratings, only the signed-in user's own are counted here. */
export interface RoundProgress extends VotingProgress {
  /** Empty when the list could not be read. */
  members: RoundMember[];
  /** `null` when the user's ratings could not be read. */
  myRatings: { rated: number; left: number } | null;
}

/** Kept apart from the pool: removing a song there does not change the setlist. */
export interface SetlistSong {
  title: string;
  artist: string;
  url: string;
}

/** The result of the band's last finished round, the best song first. */
export interface Setlist {
  createdAt: string;
  songs: SetlistSong[];
}

export interface VotingRound {
  id: string;
  songCount: number;
  startedAt: string;
}

export interface BandVotingRound extends VotingRound {
  bandId: string;
}

/** The one round the dashboard puts first, because the signed-in user still has songs to rate in it. */
export interface WaitingBand {
  bandId: string;
  title: string;
  description: string;
}

export interface DashboardBand {
  band: Band & { role: BandRole };
  /** `null` when the rounds could not be read. */
  state: string | null;
}
