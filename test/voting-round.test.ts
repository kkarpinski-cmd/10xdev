import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createBand, getMyBand, setSetlistSize, type listMyBands } from "@/lib/services/bands";
import { joinBandByInvite, rotateBandInvite } from "@/lib/services/invites";
import { addSong, listSongs, removeSong } from "@/lib/services/songs";
import {
  cancelVotingRound,
  countBandMembers,
  getVotingRound,
  listRoundsInVoting,
  startVotingRound,
} from "@/lib/services/voting-rounds";
import { withJwtSkewRetry } from "./helpers/jwt-skew-retry";
import { removeRowsThisRunCreated } from "./helpers/remove-created-rows";
import { signedOutClient, signInFreshUser } from "./helpers/sign-in";

const EMAIL_PREFIX = "voting-round-";
const PASSWORD = "Voting-Round-Passw0rd!";
const START_OWNER_ONLY_ERROR = "Only the owner can start a voting round";
const ALREADY_ON_ERROR = "A voting round is already on";
const NOT_READY_ERROR = "To start, the pool needs at least 2 songs and the band at least 2 people";
const CANCEL_OWNER_ONLY_ERROR = "Only the owner can cancel the voting round";
const ENDED_ERROR = "This voting round has already ended";
const SIZE_LOCKED_ERROR = "Setlist size cannot change during a voting round";
const SONG_IN_ROUND_ERROR = "This song is in the voting round. You can remove it when the round ends";
const REMOVE_ERROR = "You can only remove songs you added";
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

function signIn(): Promise<Client> {
  return signInFreshUser(EMAIL_PREFIX, PASSWORD, createdUserIds);
}

async function createTrackedBand(owner: Client, name: string): Promise<string> {
  const bandId = await withJwtSkewRetry(() => createBand(owner, name));
  createdBandIds.push(bandId);
  return bandId;
}

async function joinAsMember(owner: Client, bandId: string): Promise<Client> {
  const token = await rotateBandInvite(owner, bandId);
  const member = await signIn();
  expect(await withJwtSkewRetry(() => joinBandByInvite(member, token))).toBe(bandId);
  return member;
}

function addSongs(author: Client, bandId: string, count: number, prefix = "Song"): Promise<string[]> {
  return Promise.all(
    Array.from({ length: count }, (_, index) =>
      addSong(author, bandId, { title: `${prefix} ${index + 1}`, artist: "Band", url: "https://example.com/song" }),
    ),
  );
}

async function setUpBand(name: string, songCount: number) {
  const owner = await signIn();
  const bandId = await createTrackedBand(owner, name);
  const member = await joinAsMember(owner, bandId);
  const songIds = await addSongs(owner, bandId, songCount);
  return { owner, member, bandId, songIds };
}

/** The author's removals tell the drawn songs apart: a drawn song refuses to go. */
async function removeAndSplit(author: Client, bandId: string, songIds: string[]) {
  const refusals = await Promise.all(
    songIds.map((songId) =>
      removeSong(author, bandId, songId).then(
        () => null,
        (error: unknown) => (error instanceof Error ? error.message : "unknown"),
      ),
    ),
  );
  return {
    removed: songIds.filter((_, index) => refusals[index] === null),
    drawn: songIds.filter((_, index) => refusals[index] === SONG_IN_ROUND_ERROR),
  };
}

/** Read straight from the table, so only the access rules decide what comes back. */
async function drawnSongIds(client: Client): Promise<string[]> {
  const { data, error } = await client.from("voting_round_songs").select("song_id");
  if (error) {
    throw new Error(error.message);
  }
  return data.map((row: Record<string, unknown>) => String(row.song_id)).sort();
}

async function songCountOfRound(client: Client, bandId: string): Promise<number | undefined> {
  return (await getVotingRound(client, bandId))?.songCount;
}

describe("voting round", { timeout: TIMEOUT_MS }, () => {
  it("draws 10 songs from a pool of 12", async () => {
    const { owner, bandId, songIds } = await setUpBand("Round Of Ten", 12);

    await startVotingRound(owner, bandId);

    expect(await songCountOfRound(owner, bandId)).toBe(10);
    const { removed, drawn } = await removeAndSplit(owner, bandId, songIds);
    expect(removed).toHaveLength(2);
    expect(drawn).toHaveLength(10);
  });

  it.each([2, 10])("draws every song from a pool of %i", async (poolSize) => {
    const { owner, bandId, songIds } = await setUpBand("Round Of All", poolSize);

    await startVotingRound(owner, bandId);

    expect(await songCountOfRound(owner, bandId)).toBe(poolSize);
    expect((await removeAndSplit(owner, bandId, songIds)).drawn).toHaveLength(poolSize);
  });

  it("does not start with one person or with one song", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Round Not Ready");
    const [firstSongId] = await addSongs(owner, bandId, 2);
    expect(await countBandMembers(owner, bandId)).toBe(1);
    await expect(startVotingRound(owner, bandId)).rejects.toThrow(NOT_READY_ERROR);

    await joinAsMember(owner, bandId);
    await removeSong(owner, bandId, firstSongId);
    await expect(startVotingRound(owner, bandId)).rejects.toThrow(NOT_READY_ERROR);
    expect(await getVotingRound(owner, bandId)).toBeNull();

    await addSongs(owner, bandId, 1, "Another");
    await startVotingRound(owner, bandId);
    expect(await songCountOfRound(owner, bandId)).toBe(2);
  });

  it("lets only the owner start and cancel", async () => {
    const { owner, member, bandId } = await setUpBand("Round Owner Only", 2);
    const stranger = await signIn();

    await expect(startVotingRound(member, bandId)).rejects.toThrow(START_OWNER_ONLY_ERROR);
    await expect(withJwtSkewRetry(() => startVotingRound(stranger, bandId))).rejects.toThrow(START_OWNER_ONLY_ERROR);
    await expect(startVotingRound(owner, randomUUID())).rejects.toThrow(START_OWNER_ONLY_ERROR);
    await expect(startVotingRound(signedOutClient(), bandId)).rejects.toThrow();
    expect(await getVotingRound(owner, bandId)).toBeNull();

    const roundId = await startVotingRound(owner, bandId);
    await expect(cancelVotingRound(member, bandId, roundId)).rejects.toThrow(CANCEL_OWNER_ONLY_ERROR);
    await expect(cancelVotingRound(stranger, bandId, roundId)).rejects.toThrow(CANCEL_OWNER_ONLY_ERROR);
    await expect(cancelVotingRound(signedOutClient(), bandId, roundId)).rejects.toThrow();
    expect((await getVotingRound(owner, bandId))?.id).toBe(roundId);
  });

  it("keeps one round when two starts arrive together", async () => {
    const { owner, bandId } = await setUpBand("Round Race", 3);

    const starts = await Promise.allSettled([startVotingRound(owner, bandId), startVotingRound(owner, bandId)]);

    expect(starts.filter((start) => start.status === "fulfilled")).toHaveLength(1);
    await expect(startVotingRound(owner, bandId)).rejects.toThrow(ALREADY_ON_ERROR);
  });

  it("shows the round to every member, also one who joins later, and to nobody else", async () => {
    const { owner, member, bandId } = await setUpBand("Round Visible", 2);
    const quietBandId = await createTrackedBand(owner, "Round Quiet");
    const roundId = await startVotingRound(owner, bandId);
    const lateMember = await joinAsMember(owner, bandId);
    const stranger = await signIn();

    for (const client of [owner, member, lateMember]) {
      expect((await getVotingRound(client, bandId))?.id).toBe(roundId);
      expect(await listRoundsInVoting(client)).toEqual([
        { id: roundId, bandId, songCount: 2, startedAt: (await getVotingRound(client, bandId))?.startedAt },
      ]);
      expect(await countBandMembers(client, bandId)).toBe(3);
    }
    expect(await getVotingRound(owner, quietBandId)).toBeNull();

    expect(await withJwtSkewRetry(() => getVotingRound(stranger, bandId))).toBeNull();
    expect(await listRoundsInVoting(stranger)).toEqual([]);
    expect(await countBandMembers(stranger, bandId)).toBeNull();
  });

  it("lists the running rounds from the one that started first", async () => {
    const { owner, member, bandId } = await setUpBand("Round Started Second", 2);
    const otherBandId = await createTrackedBand(owner, "Round Started First");
    expect(await joinBandByInvite(member, await rotateBandInvite(owner, otherBandId))).toBe(otherBandId);
    await addSongs(owner, otherBandId, 3);

    await startVotingRound(owner, otherBandId);
    await startVotingRound(owner, bandId);

    expect((await listRoundsInVoting(member)).map((round) => round.bandId)).toEqual([otherBandId, bandId]);
  });

  it("shows the drawn songs to a member and ignores direct writes, even from the owner", async () => {
    const { owner, member, bandId, songIds } = await setUpBand("Round Direct", 11);
    const roundId = await startVotingRound(owner, bandId);

    const ownerId = (await owner.auth.getUser()).data.user?.id ?? "";
    const seenByOwner = await listSongs(owner, bandId, ownerId);
    const drawnIds = seenByOwner.filter((song) => song.inRound).map((song) => song.id);
    expect(drawnIds).toHaveLength(10);
    expect(await drawnSongIds(member)).toEqual([...drawnIds].sort());
    await owner.from("voting_rounds").update({ song_count: 5 }).eq("id", roundId);
    await owner.from("voting_rounds").delete().eq("id", roundId);
    await owner.from("voting_round_songs").delete().eq("round_id", roundId);
    for (const songId of songIds) {
      const added = await owner.from("voting_round_songs").insert({ round_id: roundId, song_id: songId });
      expect(added.error).not.toBeNull();
    }
    const quietBandId = await createTrackedBand(owner, "Round Direct Insert");
    const inserted = await owner.from("voting_rounds").insert({ band_id: quietBandId, song_count: 2 });
    expect(inserted.error).not.toBeNull();

    expect(await getVotingRound(owner, bandId)).toMatchObject({ id: roundId, songCount: 10 });
    expect(await getVotingRound(owner, quietBandId)).toBeNull();
    expect((await removeAndSplit(owner, bandId, songIds)).drawn.sort()).toEqual(drawnIds.sort());
  });

  it("leaves no trace of the draw in the system columns of the songs", async () => {
    const { owner, member, bandId } = await setUpBand("Round Trace", 12);
    await startVotingRound(owner, bandId);

    const { data } = await member.from("songs").select("xmax").eq("band_id", bandId);

    expect(data).toHaveLength(12);
    expect(new Set(data?.map((song: Record<string, unknown>) => song.xmax)).size).toBe(1);
  });

  it("leaves a song added during the round out of it", async () => {
    const { owner, member, bandId } = await setUpBand("Round Late Song", 2);
    await startVotingRound(owner, bandId);

    const lateSongIds = await addSongs(member, bandId, 1, "Late");

    expect(await songCountOfRound(owner, bandId)).toBe(2);
    expect((await removeAndSplit(member, bandId, lateSongIds)).removed).toEqual(lateSongIds);
  });

  it("tells every member, also one who joins later, which songs were drawn, and nobody else", async () => {
    const { owner, member, bandId, songIds } = await setUpBand("Round Drawn", 2);
    const [memberSongId] = await addSongs(member, bandId, 1, "Member");
    await startVotingRound(owner, bandId);

    const lateMember = await joinAsMember(owner, bandId);
    const stranger = await signIn();

    // The pool of 3 is drawn whole.
    const allSongIds = [...songIds, memberSongId].sort();
    for (const client of [owner, member, lateMember]) {
      const pool = await listSongs(client, bandId, "");
      expect(
        pool
          .filter((song) => song.inRound)
          .map((song) => song.id)
          .sort(),
      ).toEqual(allSongIds);
      expect(await drawnSongIds(client)).toEqual(allSongIds);
    }
    expect(await withJwtSkewRetry(() => drawnSongIds(stranger))).toEqual([]);
    expect(await drawnSongIds(signedOutClient())).toEqual([]);

    await expect(removeSong(member, bandId, songIds[0])).rejects.toThrow(REMOVE_ERROR);
    await expect(removeSong(owner, bandId, songIds[0])).rejects.toThrow(SONG_IN_ROUND_ERROR);
  });

  it("locks the setlist size of that band only, until the round is cancelled", async () => {
    const { owner, bandId } = await setUpBand("Round Size", 2);
    const otherBandId = await createTrackedBand(owner, "Round Size Other");
    const roundId = await startVotingRound(owner, bandId);

    await expect(setSetlistSize(owner, bandId, 5)).rejects.toThrow(SIZE_LOCKED_ERROR);
    expect((await getMyBand(owner, bandId))?.setlistSize).toBe(3);
    await setSetlistSize(owner, otherBandId, 7);
    expect((await getMyBand(owner, otherBandId))?.setlistSize).toBe(7);

    await cancelVotingRound(owner, bandId, roundId);
    await setSetlistSize(owner, bandId, 5);
    expect((await getMyBand(owner, bandId))?.setlistSize).toBe(5);
  });

  it("keeps the whole pool after a cancel and allows a new round, which the old id cannot cancel", async () => {
    const { owner, member, bandId, songIds } = await setUpBand("Round Cancel", 3);
    const {
      data: { user },
    } = await owner.auth.getUser();
    const firstRoundId = await startVotingRound(owner, bandId);

    await cancelVotingRound(owner, bandId, firstRoundId);

    expect(await getVotingRound(member, bandId)).toBeNull();
    const pool = await listSongs(owner, bandId, user?.id ?? "");
    expect(pool.map((song) => song.id).sort()).toEqual([...songIds].sort());
    await removeSong(owner, bandId, songIds[0]);

    const secondRoundId = await startVotingRound(owner, bandId);
    for (const staleId of [firstRoundId, randomUUID(), "not-a-round"]) {
      await expect(cancelVotingRound(owner, bandId, staleId)).rejects.toThrow(ENDED_ERROR);
    }
    expect(await getVotingRound(member, bandId)).toMatchObject({ id: secondRoundId, songCount: 2 });
  });

  it("does not cancel a round through another band of the same owner", async () => {
    const { owner, bandId } = await setUpBand("Round Here", 2);
    const otherBandId = await createTrackedBand(owner, "Round There");
    const roundId = await startVotingRound(owner, bandId);

    await expect(cancelVotingRound(owner, otherBandId, roundId)).rejects.toThrow(ENDED_ERROR);

    expect((await getVotingRound(owner, bandId))?.id).toBe(roundId);
  });
});
