import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createBand, databaseClient, type listMyBands } from "@/lib/services/bands";
import { joinBandByInvite, rotateBandInvite } from "@/lib/services/invites";
import { setMyName } from "@/lib/services/profiles";
import { listRoundMembers, returnToRound, skipRoundMember } from "@/lib/services/round-members";
import { countVotes, listRoundSongs, rateSong } from "@/lib/services/song-ratings";
import { addSong } from "@/lib/services/songs";
import { cancelVotingRound, startVotingRound } from "@/lib/services/voting-rounds";
import { withJwtSkewRetry } from "./helpers/jwt-skew-retry";
import { removeRowsThisRunCreated } from "./helpers/remove-created-rows";
import { signedOutClient, signInFreshUser } from "./helpers/sign-in";

const EMAIL_PREFIX = "round-members-";
const PASSWORD = "Round-Members-Passw0rd!";
const MEMBERS_ONLY_ERROR = "Only band members can skip a voting round";
const OWNER_ONLY_ERROR = "Only the owner can skip someone else";
const NOT_IN_BAND_ERROR = "This person is not in the band";
const ALREADY_VOTED_ERROR = "This person has already voted";
const LAST_VOTER_ERROR = "Someone has to vote in this round";
const RETURN_ERROR = "Only band members can vote in this round";
const NOT_VOTING_ERROR = "You are not voting in this round";
const ENDED_ERROR = "This voting round has already ended";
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

async function signIn(): Promise<SignedInUser> {
  const client = await signInFreshUser(EMAIL_PREFIX, PASSWORD, createdUserIds);
  const { data, error } = await client.auth.getUser();
  if (error) {
    throw new Error(error.message);
  }
  return { client, id: data.user.id };
}

/** A running round of two songs in a band of the owner and `memberCount` members, in the order they joined. */
async function setUpRound(name: string, memberCount: number) {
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
  const songIds: string[] = [];
  for (const title of ["Song 1", "Song 2"]) {
    songIds.push(await addSong(owner.client, bandId, { title, artist: "Band", url: "https://example.com/song" }));
  }
  const roundId = await startVotingRound(owner.client, bandId);
  return { owner, members, bandId, songIds, roundId };
}

async function rateAll(user: SignedInUser, bandId: string, roundId: string, songIds: string[]): Promise<void> {
  for (const songId of songIds) {
    await rateSong(user.client, bandId, roundId, songId, 4);
  }
}

async function statuses(user: SignedInUser, roundId: string): Promise<string[]> {
  return (await listRoundMembers(user.client, roundId)).map((member) => member.status);
}

describe("round members", { timeout: TIMEOUT_MS }, () => {
  it("lists the band with names and progress, but without ratings, and only to the band", async () => {
    const { owner, members, bandId, songIds, roundId } = await setUpRound("Members List", 1);
    const [member] = members;
    await setMyName(owner.client, "Anna");
    await rateAll(owner, bandId, roundId, songIds);
    await rateSong(member.client, bandId, roundId, songIds[0], 5);

    const ownerRow = { id: owner.id, name: "Anna", role: "owner", status: "voted" };
    const memberRow = { id: member.id, name: null, role: "member", status: "waiting" };
    expect(await listRoundMembers(owner.client, roundId)).toEqual([
      { ...ownerRow, isMe: true },
      { ...memberRow, isMe: false },
    ]);
    expect(await listRoundMembers(member.client, roundId)).toEqual([
      { ...ownerRow, isMe: false },
      { ...memberRow, isMe: true },
    ]);

    const stranger = await signIn();
    expect(await listRoundMembers(stranger.client, roundId)).toEqual([]);
    await expect(listRoundMembers(signedOutClient(), roundId)).rejects.toThrow();
  });

  it("lets a person skip themselves and the owner skip others, and nobody else", async () => {
    const { owner, members, bandId, roundId } = await setUpRound("Members Skip", 2);
    const [first, second] = members;
    const stranger = await signIn();

    await expect(skipRoundMember(first.client, bandId, roundId, second.id)).rejects.toThrow(OWNER_ONLY_ERROR);
    await expect(skipRoundMember(first.client, bandId, roundId, owner.id)).rejects.toThrow(OWNER_ONLY_ERROR);
    for (const targetId of [stranger.id, first.id]) {
      await expect(skipRoundMember(stranger.client, bandId, roundId, targetId)).rejects.toThrow(MEMBERS_ONLY_ERROR);
    }
    await expect(skipRoundMember(stranger.client, randomUUID(), roundId, stranger.id)).rejects.toThrow(
      MEMBERS_ONLY_ERROR,
    );
    for (const targetId of [stranger.id, randomUUID(), "nobody"]) {
      await expect(skipRoundMember(owner.client, bandId, roundId, targetId)).rejects.toThrow(NOT_IN_BAND_ERROR);
    }
    await expect(skipRoundMember(signedOutClient(), bandId, roundId, first.id)).rejects.toThrow();
    expect(await statuses(owner, roundId)).toEqual(["waiting", "waiting", "waiting"]);

    await skipRoundMember(first.client, bandId, roundId, first.id);
    expect(await statuses(second, roundId)).toEqual(["waiting", "skipped", "waiting"]);
    await skipRoundMember(owner.client, bandId, roundId, second.id);
    // A repeated click changes nothing.
    await skipRoundMember(owner.client, bandId, roundId, second.id);
    expect(await statuses(owner, roundId)).toEqual(["waiting", "skipped", "skipped"]);
    expect(await countVotes(first.client, roundId)).toEqual({ votedCount: 0, memberCount: 1 });
  });

  it("does not skip a person who has finished", async () => {
    const { owner, members, bandId, songIds, roundId } = await setUpRound("Members Finished", 2);
    const [member] = members;
    await rateAll(member, bandId, roundId, songIds);

    for (const user of [owner, member]) {
      await expect(skipRoundMember(user.client, bandId, roundId, member.id)).rejects.toThrow(ALREADY_VOTED_ERROR);
    }
    // The one who finished still votes, so the other one can be skipped.
    await skipRoundMember(owner.client, bandId, roundId, owner.id);
    expect(await statuses(owner, roundId)).toEqual(["skipped", "voted", "waiting"]);
    expect(await countVotes(owner.client, roundId)).toEqual({ votedCount: 1, memberCount: 2 });
  });

  it("keeps at least one person voting, also when two people skip at the same time", async () => {
    const { owner, members, bandId, roundId } = await setUpRound("Members Last", 1);
    const [member] = members;

    // Requests that happen to run one after the other would pass without the lock too, so one pair proves little.
    for (let attempt = 0; attempt < 8; attempt++) {
      const results = await Promise.allSettled(
        [owner, member].map((user) => skipRoundMember(user.client, bandId, roundId, user.id)),
      );

      const refused = results.filter((result) => result.status === "rejected");
      expect(refused).toHaveLength(1);
      expect(String(refused[0].reason)).toContain(LAST_VOTER_ERROR);
      expect((await statuses(owner, roundId)).sort()).toEqual(["skipped", "waiting"]);
      await Promise.all([owner, member].map((user) => returnToRound(user.client, bandId, roundId)));
    }
  });

  it("refuses ratings of a skipped person until they come back with their earlier ratings", async () => {
    const { owner, members, bandId, songIds, roundId } = await setUpRound("Members Return", 1);
    const [member] = members;
    const [firstSongId, secondSongId] = songIds;
    await rateSong(member.client, bandId, roundId, firstSongId, 2);
    await skipRoundMember(owner.client, bandId, roundId, member.id);

    for (const songId of songIds) {
      await expect(rateSong(member.client, bandId, roundId, songId, 5)).rejects.toThrow(NOT_VOTING_ERROR);
    }
    // The owner can only come back themselves.
    await returnToRound(owner.client, bandId, roundId);
    expect(await statuses(owner, roundId)).toEqual(["waiting", "skipped"]);
    const stranger = await signIn();
    await expect(returnToRound(stranger.client, bandId, roundId)).rejects.toThrow(RETURN_ERROR);
    await expect(returnToRound(signedOutClient(), bandId, roundId)).rejects.toThrow();

    await returnToRound(member.client, bandId, roundId);
    expect(await statuses(owner, roundId)).toEqual(["waiting", "waiting"]);
    const ratings = new Map((await listRoundSongs(member.client, roundId)).map((song) => [song.id, song.myRating]));
    expect(ratings).toEqual(
      new Map([
        [firstSongId, 2],
        [secondSongId, null],
      ]),
    );
    await rateSong(member.client, bandId, roundId, secondSongId, 3);
    expect(await statuses(owner, roundId)).toEqual(["waiting", "voted"]);
  });

  it("starts the next round with everyone and refuses the old round id", async () => {
    const { owner, members, bandId, roundId } = await setUpRound("Members Next", 1);
    const [member] = members;
    await skipRoundMember(member.client, bandId, roundId, member.id);
    await cancelVotingRound(owner.client, bandId, roundId);
    expect(await listRoundMembers(owner.client, roundId)).toEqual([]);

    const nextRoundId = await startVotingRound(owner.client, bandId);
    for (const staleId of [roundId, "not-a-round"]) {
      await expect(skipRoundMember(member.client, bandId, staleId, member.id)).rejects.toThrow(ENDED_ERROR);
      await expect(returnToRound(member.client, bandId, staleId)).rejects.toThrow(ENDED_ERROR);
    }
    expect(await statuses(owner, nextRoundId)).toEqual(["waiting", "waiting"]);
  });

  it("ignores direct writes and keeps the inner check out of the API", async () => {
    const { owner, members, bandId, roundId } = await setUpRound("Members Direct", 1);
    const [member] = members;
    const row = { round_id: roundId, user_id: owner.id };
    expect((await member.client.from("voting_round_skips").insert(row)).error).not.toBeNull();
    expect(await statuses(owner, roundId)).toEqual(["waiting", "waiting"]);

    await skipRoundMember(owner.client, bandId, roundId, member.id);
    await member.client.from("voting_round_skips").delete().eq("round_id", roundId);
    expect(await statuses(owner, roundId)).toEqual(["waiting", "skipped"]);

    const inner = await member.client.rpc("has_rated_whole_round", {
      target_round_id: roundId,
      target_user_id: owner.id,
    });
    expect(inner.error).not.toBeNull();
    // Names stay behind the list: the table still gives only the person's own.
    expect((await databaseClient(member.client).from("profiles").select("name")).data).toEqual([]);
  });
});
