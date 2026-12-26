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
  /** Drawn for the running round. Always false for someone else's song: only its author may know. */
  inRound: boolean;
}

export interface VotingRound {
  id: string;
  songCount: number;
  startedAt: string;
}
