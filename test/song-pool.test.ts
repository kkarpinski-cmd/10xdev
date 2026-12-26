import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createBand, type listMyBands } from "@/lib/services/bands";
import { joinBandByInvite, rotateBandInvite } from "@/lib/services/invites";
import {
  addSong,
  listSongs,
  removeSong,
  SONG_ARTIST_ERROR,
  SONG_REMOVE_ERROR,
  SONG_TITLE_ERROR,
  SONG_URL_ERROR,
} from "@/lib/services/songs";
import type { Song } from "@/types";
import { withJwtSkewRetry } from "./helpers/jwt-skew-retry";
import { removeRowsThisRunCreated } from "./helpers/remove-created-rows";
import { signedOutClient, signInFreshUser } from "./helpers/sign-in";

const EMAIL_PREFIX = "song-pool-";
const PASSWORD = "Song-Pool-Passw0rd!";
const MEMBERS_ONLY_ERROR = "Only band members can add songs";
const DUPLICATE_ERROR = "This song is already in the pool";
const CREEP = { title: "Creep", artist: "Radiohead", url: "https://example.com/creep" };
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

async function signInMember(owner: SignedInUser, bandId: string): Promise<SignedInUser> {
  const token = await rotateBandInvite(owner.client, bandId);
  const member = await signIn();
  expect(await withJwtSkewRetry(() => joinBandByInvite(member.client, token))).toBe(bandId);
  return member;
}

function pool(user: SignedInUser, bandId: string): Promise<Song[]> {
  return withJwtSkewRetry(() => listSongs(user.client, bandId, user.id));
}

describe("song pool", { timeout: TIMEOUT_MS }, () => {
  it("shows one pool to the owner and a member, newest first, and marks only the reader's own songs", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Pool Shared");
    const member = await signInMember(owner, bandId);

    const ownerSongId = await addSong(owner.client, bandId, CREEP);
    const memberSongId = await addSong(member.client, bandId, {
      title: "  Zombie\t",
      artist: " The Cranberries ",
      url: " http://example.com/zombie ",
    });

    const seenByOwner = await pool(owner, bandId);
    expect(seenByOwner).toEqual([
      {
        id: memberSongId,
        title: "Zombie",
        artist: "The Cranberries",
        url: "http://example.com/zombie",
        createdAt: expect.any(String) as string,
        addedByMe: false,
        inRound: false,
      },
      { id: ownerSongId, ...CREEP, createdAt: expect.any(String) as string, addedByMe: true, inRound: false },
    ]);

    const seenByMember = await pool(member, bandId);
    expect(seenByMember.map((song) => [song.id, song.addedByMe])).toEqual([
      [memberSongId, true],
      [ownerSongId, false],
    ]);
  });

  it("does not let a stranger who knows the band id read or add songs", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Pool Private");
    const songId = await addSong(owner.client, bandId, CREEP);

    const stranger = await signIn();
    expect(await pool(stranger, bandId)).toEqual([]);
    const strangerSong = { ...CREEP, title: "Karma Police" };
    await expect(addSong(stranger.client, bandId, strangerSong)).rejects.toThrow(MEMBERS_ONLY_ERROR);
    await expect(addSong(stranger.client, randomUUID(), strangerSong)).rejects.toThrow(MEMBERS_ONLY_ERROR);
    await expect(removeSong(stranger.client, bandId, songId)).rejects.toThrow(SONG_REMOVE_ERROR);

    expect((await pool(owner, bandId)).map((song) => song.id)).toEqual([songId]);
  });

  it("does not let a signed-out client read, add or remove songs", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Pool Signed Out");
    const songId = await addSong(owner.client, bandId, CREEP);

    const signedOut = signedOutClient();
    expect(await listSongs(signedOut, bandId, owner.id)).toEqual([]);
    await expect(addSong(signedOut, bandId, { ...CREEP, title: "Karma Police" })).rejects.toThrow();
    await expect(removeSong(signedOut, bandId, songId)).rejects.toThrow();

    expect((await pool(owner, bandId)).map((song) => song.id)).toEqual([songId]);
  });

  // addSong does not validate, so every value below reaches the database function.
  it("rejects values outside the rules and stores nothing", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Pool Rejected");

    for (const text of ["", "   ", "\t\n", "\u00a0", "a".repeat(201)]) {
      await expect(addSong(owner.client, bandId, { ...CREEP, title: text })).rejects.toThrow(SONG_TITLE_ERROR);
      await expect(addSong(owner.client, bandId, { ...CREEP, artist: text })).rejects.toThrow(SONG_ARTIST_ERROR);
    }

    const longUrlPrefix = "https://example.com/";
    const rejectedUrls = [
      "",
      "   ",
      "example.com/creep",
      "https://",
      "javascript:alert(1)",
      "JavaScript:alert('https://example.com')",
      "javascript:alert(1)\nhttps://example.com",
      "data:text/html,<script>alert(1)</script>",
      "ftp://example.com/creep.mp3",
      "https://example.com/my song",
      "https://example.com/\tcreep",
      longUrlPrefix + "a".repeat(2049 - longUrlPrefix.length),
    ];
    for (const url of rejectedUrls) {
      await expect(addSong(owner.client, bandId, { ...CREEP, url }), url).rejects.toThrow(SONG_URL_ERROR);
    }

    const withoutUrl = await owner.client.rpc("add_song_to_pool", {
      target_band_id: bandId,
      song_title: CREEP.title,
      song_artist: CREEP.artist,
      song_url: null,
    });
    expect(withoutUrl.error?.message).toBe(SONG_URL_ERROR);

    expect(await pool(owner, bandId)).toEqual([]);
  });

  it("accepts the length edges", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Pool Edges");
    const urlPrefix = "HTTPS://example.com/";
    const shortest = { title: "A", artist: "B", url: "http://a" };
    const longest = {
      title: "t".repeat(200),
      artist: "a".repeat(200),
      url: urlPrefix + "u".repeat(2048 - urlPrefix.length),
    };

    await addSong(owner.client, bandId, shortest);
    await addSong(owner.client, bandId, longest);

    const stored = (await pool(owner, bandId)).map(({ title, artist, url }) => ({ title, artist, url }));
    expect(stored).toEqual([longest, shortest]);
  });

  it("rejects a duplicate in one band, ignoring case and outer spaces", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Pool Duplicate");
    const otherBandId = await createTrackedBand(owner, "Pool Other");
    const member = await signInMember(owner, bandId);
    await addSong(owner.client, bandId, CREEP);

    const duplicate = { title: " creep ", artist: " RADIOHEAD ", url: "https://example.com/other-link" };
    await expect(addSong(member.client, bandId, duplicate)).rejects.toThrow(DUPLICATE_ERROR);
    expect(await pool(owner, bandId)).toHaveLength(1);

    await addSong(member.client, bandId, { ...CREEP, artist: "Stone Temple Pilots" });
    await addSong(owner.client, otherBandId, CREEP);
    expect(await pool(owner, bandId)).toHaveLength(2);
    expect(await pool(owner, otherBandId)).toHaveLength(1);
  });

  it("lets the author remove a song and add it again", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Pool Remove");
    const otherBandId = await createTrackedBand(owner, "Pool Remove Other");
    const member = await signInMember(owner, bandId);
    const keptSongId = await addSong(owner.client, bandId, { ...CREEP, title: "Karma Police" });
    const songId = await addSong(member.client, bandId, CREEP);

    await removeSong(member.client, bandId, songId);
    expect((await pool(member, bandId)).map((song) => song.id)).toEqual([keptSongId]);

    const addedAgainId = await addSong(member.client, bandId, CREEP);
    expect((await pool(member, bandId)).map((song) => song.id)).toEqual([addedAgainId, keptSongId]);

    // The author's own song, addressed through a different band.
    await expect(removeSong(owner.client, otherBandId, keptSongId)).rejects.toThrow(SONG_REMOVE_ERROR);
    expect(await pool(owner, bandId)).toHaveLength(2);
  });

  it("gives the owner and other members one error for foreign, unknown and malformed song ids", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Pool Foreign");
    const author = await signInMember(owner, bandId);
    const otherMember = await signInMember(owner, bandId);
    const songId = await addSong(author.client, bandId, CREEP);

    for (const user of [owner, otherMember]) {
      for (const id of [songId, randomUUID(), "", "not-a-song-id"]) {
        await expect(removeSong(user.client, bandId, id)).rejects.toThrow(SONG_REMOVE_ERROR);
      }
    }

    expect((await pool(author, bandId)).map((song) => song.id)).toEqual([songId]);
  });

  it("ignores direct writes to songs, even from the author", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Pool Direct");
    await addSong(owner.client, bandId, CREEP);
    const before = await pool(owner, bandId);

    await owner.client.from("songs").insert({
      band_id: bandId,
      title: "Karma Police",
      artist: "Radiohead",
      url: "https://example.com/karma-police",
      added_by: owner.id,
    });
    expect(await pool(owner, bandId)).toEqual(before);

    await owner.client.from("songs").update({ title: "Changed" }).eq("band_id", bandId);
    expect(await pool(owner, bandId)).toEqual(before);

    await owner.client.from("songs").delete().eq("band_id", bandId);
    expect(await pool(owner, bandId)).toEqual(before);
  });
});
