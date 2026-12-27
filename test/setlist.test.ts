import { afterEach, describe, expect, it } from "vitest";
import { createBand, databaseClient, type listMyBands, setSetlistSize } from "@/lib/services/bands";
import { joinBandByInvite, rotateBandInvite } from "@/lib/services/invites";
import { returnToRound, skipRoundMember } from "@/lib/services/round-members";
import { getSetlist, listBandIdsWithSetlist } from "@/lib/services/setlists";
import { listRoundSongs, rateSong } from "@/lib/services/song-ratings";
import { addSong, listSongs, removeSong } from "@/lib/services/songs";
import { cancelVotingRound, getVotingRound, startVotingRound } from "@/lib/services/voting-rounds";
import { withJwtSkewRetry } from "./helpers/jwt-skew-retry";
import { removeRowsThisRunCreated } from "./helpers/remove-created-rows";
import { signedOutClient, signInFreshUser } from "./helpers/sign-in";

const EMAIL_PREFIX = "setlist-";
const PASSWORD = "Setlist-Passw0rd!";
const ENDED_ERROR = "This voting round has already ended";
// Each signed-in user waits 1.1 s, and a skewed JWT can add up to 5 s of retries.
const TIMEOUT_MS = 30_000;
const createdUserIds: string[] = [];
const createdBandIds: string[] = [];

afterEach(async () => {
  const bandIds = createdBandIds.splice(0);
  const userIds = createdUserIds.splice(0);
  await removeRowsThisRunCreated({ bandIds, userIds });
});

interface SignedInUser {
  client: Parameters<typeof listMyBands>[0];
  id: string;
}

/** Scores by song title. */
type Scores = Record<string, number>;

async function signIn(): Promise<SignedInUser> {
  const client = await signInFreshUser(EMAIL_PREFIX, PASSWORD, createdUserIds);
  const { data, error } = await client.auth.getUser();
  if (error) {
    throw new Error(error.message);
  }
  return { client, id: data.user.id };
}

/** A band of the owner and `memberCount` members. The songs are added one by one, so the first title is the oldest. */
async function setUpBand(name: string, memberCount: number, titles: string[]) {
  const owner = await signIn();
  const bandId = await withJwtSkewRetry(() => createBand(owner.client, name));
  createdBandIds.push(bandId);
  const token = await rotateBandInvite(owner.client, bandId);
  const members: SignedInUser[] = [];
  for (let index = 0; index < memberCount; index += 1) {
    const member = await signIn();
    await withJwtSkewRetry(() => joinBandByInvite(member.client, token));
    members.push(member);
  }
  const songIds = new Map<string, string>();
  for (const title of titles) {
    songIds.set(title, await addSong(owner.client, bandId, song(title)));
  }

  /** Returns what each rating answered: whether it ended the round. */
  async function rate(user: SignedInUser, roundId: string, scores: Scores): Promise<boolean[]> {
    const answers: boolean[] = [];
    for (const [title, score] of Object.entries(scores)) {
      answers.push(await rateSong(user.client, bandId, roundId, songIds.get(title) ?? "", score));
    }
    return answers;
  }
  return { owner, members, bandId, songIds, rate };
}

function song(title: string) {
  return { title, artist: `${title} Band`, url: `https://example.com/${title.toLowerCase()}` };
}

async function setlistTitles(user: SignedInUser, bandId: string): Promise<string[] | null> {
  const setlist = await getSetlist(user.client, bandId);
  return setlist?.songs.map(({ title }) => title) ?? null;
}

describe("setlist", { timeout: TIMEOUT_MS }, () => {
  it("appears with the last missing rating, best song first, and ends the round", async () => {
    const { owner, members, bandId, rate } = await setUpBand("Setlist Last Vote", 1, ["A", "B", "C", "D"]);
    const [member] = members;
    const roundId = await startVotingRound(owner.client, bandId);

    expect(await rate(owner, roundId, { A: 1, B: 4, C: 5, D: 2 })).toEqual([false, false, false, false]);
    expect(await rate(member, roundId, { A: 2, B: 3, C: 5 })).toEqual([false, false, false]);
    for (const user of [owner, member]) {
      expect(await getSetlist(user.client, bandId)).toBeNull();
      expect(await listBandIdsWithSetlist(user.client)).toEqual(new Set());
    }
    expect((await getVotingRound(owner.client, bandId))?.id).toBe(roundId);

    expect(await rate(member, roundId, { D: 3 })).toEqual([true]);
    for (const user of [owner, member]) {
      expect((await getSetlist(user.client, bandId))?.songs).toEqual([song("C"), song("B"), song("D")]);
      expect(await listBandIdsWithSetlist(user.client)).toEqual(new Set([bandId]));
      expect(await getVotingRound(user.client, bandId)).toBeNull();
      expect(await listRoundSongs(user.client, roundId)).toEqual([]);
    }
    await expect(rate(member, roundId, { D: 5 })).rejects.toThrow(ENDED_ERROR);

    // Every song of the round is still in the pool, and none of them is locked by the round.
    const pool = await listSongs(owner.client, bandId, owner.id);
    expect(pool.map(({ title, inRound }) => [title, inRound])).toEqual([
      ["D", false],
      ["C", false],
      ["B", false],
      ["A", false],
    ]);
  });

  it("appears when the last missing person is skipped, without the ratings they gave before", async () => {
    const { owner, members, bandId, rate } = await setUpBand("Setlist Skip", 2, ["A", "B"]);
    const [voter, skipped] = members;
    const roundId = await startVotingRound(owner.client, bandId);
    await rate(owner, roundId, { A: 3, B: 2 });
    // With this 5 the song B would win.
    await rate(skipped, roundId, { B: 5 });

    await skipRoundMember(owner.client, bandId, roundId, skipped.id);
    expect(await getSetlist(owner.client, bandId)).toBeNull();
    await returnToRound(skipped.client, bandId, roundId);
    await rate(voter, roundId, { A: 3, B: 3 });
    expect(await getSetlist(owner.client, bandId)).toBeNull();

    await skipRoundMember(skipped.client, bandId, roundId, skipped.id);
    expect(await setlistTitles(skipped, bandId)).toEqual(["A", "B"]);
    expect(await getVotingRound(owner.client, bandId)).toBeNull();
  });

  it("breaks a tie with the number of fives, then with the song that has been in the pool longer", async () => {
    const { owner, members, bandId, rate } = await setUpBand("Setlist Tie", 1, ["A", "B", "C", "D"]);
    const roundId = await startVotingRound(owner.client, bandId);
    await rate(owner, roundId, { A: 3, B: 3, C: 5, D: 1 });
    await rate(members[0], roundId, { A: 3, B: 3, C: 1, D: 1 });

    expect(await setlistTitles(owner, bandId)).toEqual(["C", "A", "B"]);
  });

  it("has as many songs as the owner set, or the whole round when it is smaller", async () => {
    const { owner, members, bandId, rate } = await setUpBand("Setlist Size", 1, ["A", "B", "C"]);
    for (const [size, titles] of [
      [1, ["C"]],
      [2, ["C", "B"]],
      [10, ["C", "B", "A"]],
    ] as const) {
      await setSetlistSize(owner.client, bandId, size);
      const roundId = await startVotingRound(owner.client, bandId);
      await rate(owner, roundId, { A: 1, B: 2, C: 3 });
      await rate(members[0], roundId, { A: 1, B: 2, C: 3 });
      expect(await setlistTitles(owner, bandId)).toEqual(titles);
    }
  });

  it("stays as it was until the next round is finished", async () => {
    const { owner, members, bandId, songIds, rate } = await setUpBand("Setlist Stays", 1, ["A", "B", "C"]);
    const [member] = members;
    await setSetlistSize(owner.client, bandId, 2);
    const firstRoundId = await startVotingRound(owner.client, bandId);
    await rate(owner, firstRoundId, { A: 5, B: 4, C: 1 });
    await rate(member, firstRoundId, { A: 5, B: 4, C: 1 });
    const first = await getSetlist(owner.client, bandId);
    expect(first?.songs).toEqual([song("A"), song("B")]);

    await setSetlistSize(owner.client, bandId, 1);
    await removeSong(owner.client, bandId, songIds.get("A") ?? "");
    const cancelledId = await startVotingRound(owner.client, bandId);
    await rate(owner, cancelledId, { B: 1, C: 5 });
    await cancelVotingRound(owner.client, bandId, cancelledId);
    const nextRoundId = await startVotingRound(owner.client, bandId);
    await rate(owner, nextRoundId, { B: 1, C: 5 });
    expect(await getSetlist(member.client, bandId)).toEqual(first);

    await rate(member, nextRoundId, { B: 1, C: 5 });
    expect((await getSetlist(member.client, bandId))?.songs).toEqual([song("C")]);
  });

  it("is made once when the last two people finish at the same time", async () => {
    const { owner, members, bandId, rate } = await setUpBand("Setlist Race", 1, ["A", "B"]);
    // Requests that happen to run one after the other would pass without the lock too, so one pair proves little.
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const roundId = await startVotingRound(owner.client, bandId);
      const users = [owner, members[0]];
      for (const user of users) await rate(user, roundId, { A: 2 });

      const answers = await Promise.all(users.map((user) => rate(user, roundId, { B: 4 })));

      expect(answers.flat().sort()).toEqual([false, true]);
      expect(await setlistTitles(owner, bandId)).toEqual(["B", "A"]);
      expect(await getVotingRound(owner.client, bandId)).toBeNull();
    }
  });

  it("is hidden from anyone outside the band, and nobody can change it or end a round directly", async () => {
    const { owner, members, bandId, rate } = await setUpBand("Setlist Private", 1, ["A", "B"]);
    const [member] = members;
    const roundId = await startVotingRound(owner.client, bandId);
    await rate(owner, roundId, { A: 5, B: 1 });
    await rate(member, roundId, { A: 5, B: 1 });
    const setlist = await getSetlist(owner.client, bandId);
    expect(setlist?.songs).toEqual([song("A"), song("B")]);

    const stranger = await signIn();
    expect(await getSetlist(stranger.client, bandId)).toBeNull();
    expect(await listBandIdsWithSetlist(stranger.client)).toEqual(new Set());
    // Asked without the setlist around them, so the access rule of the songs themselves decides.
    expect((await databaseClient(stranger.client).from("setlist_songs").select("title")).data).toEqual([]);
    for (const table of ["setlists", "setlist_songs"] as const) {
      // Hosted Supabase answers with an error, the local one with no rows.
      expect((await databaseClient(signedOutClient()).from(table).select("band_id")).data ?? []).toEqual([]);
    }

    // Without a setlist of its own, so only the access rule can refuse an insert.
    const emptyBandId = await createBand(owner.client, "Setlist Empty");
    createdBandIds.push(emptyBandId);
    for (const { client } of [owner, member, stranger]) {
      const row = { band_id: bandId, position: 3, ...song("C") };
      expect((await databaseClient(client).from("setlist_songs").insert(row)).error).not.toBeNull();
      await databaseClient(client).from("setlist_songs").update({ title: "Changed" }).eq("band_id", bandId);
      await databaseClient(client).from("setlist_songs").delete().eq("band_id", bandId);
      const otherSetlist = { band_id: emptyBandId };
      expect((await databaseClient(client).from("setlists").insert(otherSetlist)).error).not.toBeNull();
      await databaseClient(client).from("setlists").update({ created_at: "2020-01-01" }).eq("band_id", bandId);
      await databaseClient(client).from("setlists").delete().eq("band_id", bandId);
    }
    expect(await getSetlist(member.client, bandId)).toEqual(setlist);
    expect(await getSetlist(owner.client, emptyBandId)).toBeNull();

    const nextRoundId = await startVotingRound(owner.client, bandId);
    const inner = await owner.client.rpc("close_finished_round", { target_round_id: nextRoundId });
    expect(inner.error?.message).toContain("permission denied");
  });
});
