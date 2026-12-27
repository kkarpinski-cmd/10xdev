import { describe, expect, it } from "vitest";
import { dashboardBands } from "@/lib/dashboard-bands";
import type { Band, BandRole, RoundMember, RoundProgress } from "@/types";

type Person = [name: string | null, status: RoundMember["status"]];

const NOT_READ: RoundProgress = { members: [], votedCount: null, memberCount: null, myRatings: null };

function band(id: string, name: string): Band & { role: BandRole } {
  return { id, name, role: "member", createdAt: "2026-04-12T15:04:05.000Z" };
}

const nightShift = band("night", "Night Shift");
const garageTrio = band("garage", "Garage Trio");
const quietHours = band("quiet", "Quiet Hours");
const bands = [nightShift, garageTrio, quietHours];

/** The signed-in user is Anna. */
function progress(myStatus: RoundMember["status"], left: number | null, ...others: Person[]): RoundProgress {
  const people: Person[] = [["Anna", myStatus], ...others];
  return {
    members: people.map(([name, status], index) => ({
      id: String(index),
      name,
      role: index === 0 ? "owner" : "member",
      status,
      isMe: index === 0,
    })),
    votedCount: null,
    memberCount: null,
    myRatings: left === null ? null : { rated: 10 - left, left },
  };
}

/** Night Shift is the only band with a round. */
function withRound(roundProgress: RoundProgress) {
  const { waiting, others } = dashboardBands({
    bands: [nightShift],
    rounds: [{ bandId: "night", progress: roundProgress }],
    setlistBandIds: new Set(["night"]),
  });
  return { waiting, states: others.map(({ state }) => state) };
}

describe("the band that waits for the user's ratings", () => {
  it("is the one whose round started first, and the others keep their order", () => {
    const { waiting, others } = dashboardBands({
      bands,
      rounds: [
        { bandId: "garage", progress: progress("waiting", 6, ["Kuba", "voted"]) },
        { bandId: "night", progress: progress("waiting", 3, ["Kuba", "voted"]) },
      ],
      setlistBandIds: new Set(),
    });

    expect(waiting).toEqual({
      bandId: "garage",
      title: "Garage Trio is waiting for your ratings.",
      description: "6 songs to rate. Kuba has already voted.",
    });
    expect(others).toEqual([
      { band: nightShift, state: "Waiting for your ratings" },
      { band: quietHours, state: "No voting round" },
    ]);
  });

  it("is a later round when the user has finished the older one", () => {
    const { waiting, others } = dashboardBands({
      bands,
      rounds: [
        { bandId: "night", progress: progress("voted", 0, ["Kuba", "waiting"]) },
        { bandId: "garage", progress: progress("waiting", 6, ["Kuba", "waiting"]) },
      ],
      setlistBandIds: new Set(["quiet"]),
    });

    expect(waiting?.bandId).toBe("garage");
    expect(others.map(({ state }) => state)).toEqual(["Voting, waiting for Kuba", "Setlist ready"]);
  });

  it.each<[string, number, Person[]]>([
    ["6 songs to rate.", 6, [["Kuba", "waiting"]]],
    ["1 song to rate.", 1, [["Kuba", "skipped"]]],
    [
      "6 songs to rate. Kuba has already voted.",
      6,
      [
        ["Kuba", "voted"],
        ["Ola", "waiting"],
      ],
    ],
    ["6 songs to rate. 1 person has already voted.", 6, [[null, "voted"]]],
    [
      "2 songs to rate. 2 people have already voted.",
      2,
      [
        ["Kuba", "voted"],
        [null, "voted"],
      ],
    ],
  ])("says: %s", (description, left, others) => {
    const { waiting, states } = withRound(progress("waiting", left, ...others));
    expect(waiting?.description).toBe(description);
    expect(states).toEqual([]);
  });
});

describe("the state of a band that does not wait for the user", () => {
  it.each<[string, string, RoundProgress]>([
    ["Voting, waiting for Kuba", "a skipped user", progress("skipped", 4, ["Kuba", "waiting"])],
    ["Voting, waiting for Kuba", "a user who has voted", progress("voted", 0, ["Kuba", "waiting"], ["Ola", "voted"])],
    ["Voting, waiting for 1 person", "a person without a name", progress("voted", 0, [null, "waiting"])],
    ["Voting, waiting for 2 people", "two people", progress("voted", 0, ["Kuba", "waiting"], [null, "waiting"])],
    ["Voting", "a progress that could not be read", NOT_READ],
    ["Voting", "the user's ratings that could not be read", progress("waiting", null, ["Kuba", "waiting"])],
    ["Voting", "people who could not be read", { ...NOT_READ, myRatings: { rated: 0, left: 6 } }],
  ])("is: %s, for %s", (state, _case, roundProgress) => {
    // The band also has an older setlist, which the running round hides.
    expect(withRound(roundProgress)).toEqual({ waiting: null, states: [state] });
  });

  it("tells a setlist from no round at all", () => {
    const { waiting, others } = dashboardBands({ bands, rounds: [], setlistBandIds: new Set(["garage"]) });
    expect(waiting).toBeNull();
    expect(others.map(({ state }) => state)).toEqual(["No voting round", "Setlist ready", "No voting round"]);
  });

  it("is missing when the rounds could not be read", () => {
    const { waiting, others } = dashboardBands({ bands, rounds: null, setlistBandIds: new Set(["garage"]) });
    expect(waiting).toBeNull();
    expect(others).toEqual(bands.map((shown) => ({ band: shown, state: null })));
  });
});
