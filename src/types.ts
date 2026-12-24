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
