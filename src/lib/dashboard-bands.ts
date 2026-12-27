import type { Band, BandRole, DashboardBand, RoundMember, RoundProgress, WaitingBand } from "@/types";

export const NO_ROUND_STATE = "No voting round";

interface RunningRound {
  bandId: string;
  progress: RoundProgress;
}

interface DashboardInput {
  bands: (Band & { role: BandRole })[];
  /** The oldest first. `null` when they could not be read. */
  rounds: RunningRound[] | null;
  setlistBandIds: Set<string>;
}

function waitsForMe({ members, myRatings }: RoundProgress): boolean {
  const me = members.find((member) => member.isMe);
  return me?.status === "waiting" && myRatings !== null && myRatings.left > 0;
}

/** The name of the only person, or a number: "Kuba", "1 person", "3 people". */
function peopleLabel(people: RoundMember[]): string {
  if (people.length === 1) return people[0].name ?? "1 person";
  return `${people.length} people`;
}

function waitingBand(band: Band, { members, myRatings }: RoundProgress): WaitingBand {
  const left = myRatings?.left ?? 0;
  const voted = members.filter((member) => member.status === "voted");
  const sentences = [`${left} ${left === 1 ? "song" : "songs"} to rate.`];
  if (voted.length > 0) {
    sentences.push(`${peopleLabel(voted)} ${voted.length === 1 ? "has" : "have"} already voted.`);
  }
  return {
    bandId: band.id,
    title: `${band.name} is waiting for your ratings.`,
    description: sentences.join(" "),
  };
}

function roundState(progress: RoundProgress): string {
  if (waitsForMe(progress)) return "Waiting for your ratings";
  const me = progress.members.find((member) => member.isMe);
  // Without the user's own ratings it is not known whether the band waits for them.
  if (me?.status === "waiting" && progress.myRatings === null) return "Voting";
  const others = progress.members.filter((member) => !member.isMe && member.status === "waiting");
  return others.length > 0 ? `Voting, waiting for ${peopleLabel(others)}` : "Voting";
}

/** Picks the band with the oldest round that waits for the user's ratings, and describes the others in their order. */
export function dashboardBands({ bands, rounds, setlistBandIds }: DashboardInput): {
  waiting: WaitingBand | null;
  others: DashboardBand[];
} {
  const progressByBand = new Map(rounds?.map((round) => [round.bandId, round.progress]));

  function stateOf(bandId: string): string | null {
    if (rounds === null) return null;
    const progress = progressByBand.get(bandId);
    if (progress) return roundState(progress);
    return setlistBandIds.has(bandId) ? "Setlist ready" : NO_ROUND_STATE;
  }

  let waiting: WaitingBand | null = null;
  for (const round of rounds ?? []) {
    const band = bands.find(({ id }) => id === round.bandId);
    if (band && waitsForMe(round.progress)) {
      waiting = waitingBand(band, round.progress);
      break;
    }
  }

  return {
    waiting,
    others: bands.filter((band) => band.id !== waiting?.bandId).map((band) => ({ band, state: stateOf(band.id) })),
  };
}
