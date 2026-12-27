import { createHash, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createBand, type listMyBands } from "@/lib/services/bands";
import { joinBandByInvite, rotateBandInvite } from "@/lib/services/invites";
import { listRoundMembers } from "@/lib/services/round-members";
import { listRoundSongs, rateSong } from "@/lib/services/song-ratings";
import { addSong } from "@/lib/services/songs";
import { cancelVotingRound, startVotingRound } from "@/lib/services/voting-rounds";
import { withJwtSkewRetry } from "./helpers/jwt-skew-retry";
import { removeRowsThisRunCreated } from "./helpers/remove-created-rows";
import { signedOutClient, signInFreshUser } from "./helpers/sign-in";

const EMAIL_PREFIX = "song-ratings-";
const PASSWORD = "Song-Ratings-Passw0rd!";
const MEMBERS_ONLY_ERROR = "Only band members can rate songs";
const SCORE_ERROR = "Rating must be 1–5";
const ENDED_ERROR = "This voting round has already ended";
const NOT_IN_ROUND_ERROR = "This song is not in the voting round";
const SONG_URL = "https://example.com/song";
// Each signed-in user waits 1.1 s, and a skewed JWT can add up to 5 s of retries.
const TIMEOUT_MS = 30_000;
const createdUserIds: string[] = [];
const createdBandIds: string[] = [];

afterEach(async () => {
  const bandIds = createdBandIds.splice(0);
  const userIds = createdUserIds.splice(0);
  await removeRowsThisRunCreated({ bandIds, userIds });
});

type Client = Parameters<typeof listMyBands>[0];

interface SignedInUser {
  client: Client;
  id: string;
}

interface StoredRating {
  songId: string;
  userId: string;
  score: number;
}

async function signIn(): Promise<SignedInUser> {
  const client = await signInFreshUser(EMAIL_PREFIX, PASSWORD, createdUserIds);
  const currentUser = await client.auth.getUser();
  if (currentUser.error) {
    throw new Error(currentUser.error.message);
  }
  return { client, id: currentUser.data.user.id };
}

async function createTrackedBand(owner: SignedInUser, name: string): Promise<string> {
  const bandId = await withJwtSkewRetry(() => createBand(owner.client, name));
  createdBandIds.push(bandId);
  return bandId;
}

async function joinAsMember(owner: SignedInUser, bandId: string): Promise<SignedInUser> {
  const token = await rotateBandInvite(owner.client, bandId);
  const member = await signIn();
  expect(await withJwtSkewRetry(() => joinBandByInvite(member.client, token))).toBe(bandId);
  return member;
}

/** A band of two people with a running round drawn from a pool of `songCount`. */
async function setUpRound(name: string, songCount: number) {
  const owner = await signIn();
  const bandId = await createTrackedBand(owner, name);
  const member = await joinAsMember(owner, bandId);
  const songIds = await Promise.all(
    Array.from({ length: songCount }, (_, index) =>
      addSong(owner.client, bandId, { title: `Song ${index + 1}`, artist: "Band", url: SONG_URL }),
    ),
  );
  const roundId = await startVotingRound(owner.client, bandId);
  return { owner, member, bandId, songIds, roundId };
}

/** Read straight from the table, so only the access rules decide what comes back. */
async function readRatings(client: Client): Promise<StoredRating[]> {
  const { data, error } = await client.from("song_ratings").select("song_id, user_id, score");
  if (error) {
    throw new Error(error.message);
  }
  return data.map((row: Record<string, unknown>) => ({
    songId: String(row.song_id),
    userId: String(row.user_id),
    score: Number(row.score),
  }));
}

async function roundSongMarks(client: Client, roundId: string): Promise<string[]> {
  const { data, error } = await client.from("voting_round_songs").select("xmax").eq("round_id", roundId);
  if (error) {
    throw new Error(error.message);
  }
  return data.map((row: Record<string, unknown>) => String(row.xmax));
}

/** `null` when the person may not see the round. */
async function countVoters(client: Client, roundId: string): Promise<number | null> {
  const members = await listRoundMembers(client, roundId);
  return members.length === 0 ? null : members.filter((member) => member.status === "voted").length;
}

async function songOrder(user: SignedInUser, roundId: string): Promise<string[]> {
  return (await listRoundSongs(user.client, roundId)).map((song) => song.id);
}

function expectedOrder(user: SignedInUser, roundId: string, songIds: string[]): string[] {
  return songIds
    .map((songId) => ({
      songId,
      hash: createHash("md5")
        .update(roundId + user.id + songId)
        .digest("hex"),
    }))
    .sort((left, right) => (left.hash < right.hash ? -1 : 1))
    .map(({ songId }) => songId);
}

describe("song ratings", { timeout: TIMEOUT_MS }, () => {
  it("lists the songs of the round and keeps one rating per song, which a second one replaces", async () => {
    const { owner, bandId, songIds, roundId } = await setUpRound("Ratings One", 2);
    const [songId, otherSongId] = songIds;
    const listed = await listRoundSongs(owner.client, roundId);
    expect(listed).toHaveLength(2);
    expect(listed).toContainEqual({ id: songId, title: "Song 1", artist: "Band", url: SONG_URL, myRating: null });
    expect(listed).toContainEqual({ id: otherSongId, title: "Song 2", artist: "Band", url: SONG_URL, myRating: null });

    await rateSong(owner.client, bandId, roundId, songId, 2);
    expect(await readRatings(owner.client)).toEqual([{ songId, userId: owner.id, score: 2 }]);
    await rateSong(owner.client, bandId, roundId, songId, 4);
    expect(await readRatings(owner.client)).toEqual([{ songId, userId: owner.id, score: 4 }]);

    const ratings = new Map((await listRoundSongs(owner.client, roundId)).map((song) => [song.id, song.myRating]));
    expect(ratings.get(songId)).toBe(4);
    expect(ratings.get(otherSongId)).toBeNull();
  });

  it("accepts 1 and 5 and rejects scores outside them", async () => {
    const { owner, bandId, songIds, roundId } = await setUpRound("Ratings Range", 2);
    const [songId] = songIds;

    for (const score of [0, 6]) {
      await expect(rateSong(owner.client, bandId, roundId, songId, score)).rejects.toThrow(SCORE_ERROR);
    }
    const withoutScore = await owner.client.rpc("rate_song", {
      target_band_id: bandId,
      target_round_id: roundId,
      target_song_id: songId,
      new_score: null,
    });
    expect(withoutScore.error?.message).toBe(SCORE_ERROR);
    expect(await readRatings(owner.client)).toEqual([]);

    for (const score of [1, 5]) {
      await rateSong(owner.client, bandId, roundId, songId, score);
      expect(await readRatings(owner.client)).toEqual([{ songId, userId: owner.id, score }]);
    }
  });

  it("keeps the round, its ratings and the number of voters from anyone outside the band", async () => {
    const { owner, bandId, songIds, roundId } = await setUpRound("Ratings Private", 2);
    const [songId] = songIds;
    await rateSong(owner.client, bandId, roundId, songId, 3);
    const stranger = await signIn();
    const ownBandId = await createTrackedBand(stranger, "Ratings Stranger");

    expect(await listRoundSongs(stranger.client, roundId)).toEqual([]);
    expect(await countVoters(stranger.client, roundId)).toBeNull();
    expect(await readRatings(stranger.client)).toEqual([]);
    for (const score of [3, 0]) {
      await expect(rateSong(stranger.client, bandId, roundId, songId, score)).rejects.toThrow(MEMBERS_ONLY_ERROR);
    }
    await expect(rateSong(stranger.client, randomUUID(), roundId, songId, 3)).rejects.toThrow(MEMBERS_ONLY_ERROR);
    // A band of their own does not open someone else's round.
    await expect(rateSong(stranger.client, ownBandId, roundId, songId, 3)).rejects.toThrow(ENDED_ERROR);

    const signedOut = signedOutClient();
    await expect(listRoundSongs(signedOut, roundId)).rejects.toThrow();
    await expect(listRoundMembers(signedOut, roundId)).rejects.toThrow();
    await expect(rateSong(signedOut, bandId, roundId, songId, 3)).rejects.toThrow();
    expect(await readRatings(signedOut)).toEqual([]);

    expect(await readRatings(owner.client)).toEqual([{ songId, userId: owner.id, score: 3 }]);
  });

  it("shows each person only their own ratings", async () => {
    const { owner, member, bandId, songIds, roundId } = await setUpRound("Ratings Own", 2);
    const [songId] = songIds;

    await rateSong(owner.client, bandId, roundId, songId, 5);
    expect(await readRatings(member.client)).toEqual([]);
    expect((await listRoundSongs(member.client, roundId)).map((song) => song.myRating)).toEqual([null, null]);

    await rateSong(member.client, bandId, roundId, songId, 1);
    expect(await readRatings(member.client)).toEqual([{ songId, userId: member.id, score: 1 }]);
    expect(await readRatings(owner.client)).toEqual([{ songId, userId: owner.id, score: 5 }]);
    const seenByOwner = await listRoundSongs(owner.client, roundId);
    expect(seenByOwner.find((song) => song.id === songId)?.myRating).toBe(5);
  });

  it("ignores direct writes to ratings", async () => {
    const { owner, member, bandId, songIds, roundId } = await setUpRound("Ratings Direct", 2);
    const [songId, otherSongId] = songIds;
    await rateSong(member.client, bandId, roundId, songId, 2);

    for (const userId of [member.id, owner.id]) {
      const row = { round_id: roundId, song_id: otherSongId, user_id: userId, score: 5 };
      const inserted = await member.client.from("song_ratings").insert(row);
      expect(inserted.error).not.toBeNull();
    }
    for (const user of [member, owner]) {
      await user.client.from("song_ratings").update({ score: 5 }).eq("round_id", roundId);
      await user.client.from("song_ratings").delete().eq("round_id", roundId);
    }

    expect(await readRatings(member.client)).toEqual([{ songId, userId: member.id, score: 2 }]);
    expect(await readRatings(owner.client)).toEqual([]);
  });

  it("leaves no trace of the rated song in the system columns of the round", async () => {
    const { owner, member, bandId, songIds, roundId } = await setUpRound("Ratings Trace", 3);
    const untouched = await roundSongMarks(member.client, roundId);
    expect(untouched).toHaveLength(3);

    // A new rating, a changed one, and one from another person.
    for (const [user, score] of [
      [owner, 2],
      [owner, 4],
      [member, 5],
    ] as const) {
      await rateSong(user.client, bandId, roundId, songIds[0], score);

      const marks = await roundSongMarks(member.client, roundId);
      expect(marks).toHaveLength(3);
      expect(new Set(marks).size).toBe(1);
      expect(marks).not.toEqual(untouched);
    }
  });

  it("rejects a song from the pool that was not drawn", async () => {
    const { owner, bandId, songIds, roundId } = await setUpRound("Ratings Not Drawn", 11);
    const drawnIds = await songOrder(owner, roundId);
    const leftOut = songIds.filter((songId) => !drawnIds.includes(songId));
    expect(drawnIds).toHaveLength(10);
    expect(leftOut).toHaveLength(1);

    for (const songId of [...leftOut, randomUUID(), "not-a-song"]) {
      await expect(rateSong(owner.client, bandId, roundId, songId, 3)).rejects.toThrow(NOT_IN_ROUND_ERROR);
    }

    expect(await readRatings(owner.client)).toEqual([]);
  });

  it("gives each person their own order, the same on every read", async () => {
    const { owner, member, bandId, songIds, roundId } = await setUpRound("Ratings Order", 10);
    const ownerOrder = expectedOrder(owner, roundId, songIds);
    const memberOrder = expectedOrder(member, roundId, songIds);
    expect(ownerOrder).not.toEqual(memberOrder);

    expect(await songOrder(owner, roundId)).toEqual(ownerOrder);
    expect(await songOrder(member, roundId)).toEqual(memberOrder);

    await rateSong(owner.client, bandId, roundId, ownerOrder[4], 3);
    expect(await songOrder(owner, roundId)).toEqual(ownerOrder);
    expect(await songOrder(member, roundId)).toEqual(memberOrder);
  });

  it("counts a person only after they rate every song, also one who joined after the start", async () => {
    const { owner, member, bandId, songIds, roundId } = await setUpRound("Ratings Count", 2);
    const [firstSongId, secondSongId] = songIds;
    expect(await countVoters(owner.client, roundId)).toBe(0);

    await rateSong(owner.client, bandId, roundId, firstSongId, 3);
    await rateSong(owner.client, bandId, roundId, firstSongId, 4);
    // Two ratings of the round from two people do not make one finished person.
    await rateSong(member.client, bandId, roundId, secondSongId, 3);
    expect(await countVoters(owner.client, roundId)).toBe(0);

    await rateSong(owner.client, bandId, roundId, secondSongId, 5);
    expect(await countVoters(owner.client, roundId)).toBe(1);
    expect(await countVoters(member.client, roundId)).toBe(1);

    const lateMember = await joinAsMember(owner, bandId);
    expect(await countVoters(lateMember.client, roundId)).toBe(1);
    expect((await songOrder(lateMember, roundId)).sort()).toEqual([...songIds].sort());
    for (const songId of songIds) {
      await rateSong(lateMember.client, bandId, roundId, songId, 1);
    }
    expect(await countVoters(owner.client, roundId)).toBe(2);
  });

  it("deletes the ratings with a cancelled round and starts the next one without any", async () => {
    const { owner, member, bandId, songIds, roundId } = await setUpRound("Ratings Cancel", 2);
    for (const songId of songIds) {
      await rateSong(owner.client, bandId, roundId, songId, 5);
    }
    // The last missing rating would end the round.
    await rateSong(member.client, bandId, roundId, songIds[0], 5);
    expect(await countVoters(owner.client, roundId)).toBe(1);

    await cancelVotingRound(owner.client, bandId, roundId);

    for (const user of [owner, member]) {
      expect(await readRatings(user.client)).toEqual([]);
      expect(await listRoundSongs(user.client, roundId)).toEqual([]);
      expect(await countVoters(user.client, roundId)).toBeNull();
    }

    const nextRoundId = await startVotingRound(owner.client, bandId);
    for (const staleId of [roundId, randomUUID(), "not-a-round"]) {
      await expect(rateSong(member.client, bandId, staleId, songIds[0], 3)).rejects.toThrow(ENDED_ERROR);
    }
    for (const user of [owner, member]) {
      expect(await readRatings(user.client)).toEqual([]);
      expect((await listRoundSongs(user.client, nextRoundId)).map((song) => song.myRating)).toEqual([null, null]);
    }
    expect(await countVoters(owner.client, nextRoundId)).toBe(0);
  });
});
