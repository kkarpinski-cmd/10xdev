// Cookie requests against a preview that is already running (`npm run preview`).
// `npm test` leaves this file out. Run it with: npm run test:http

import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  bandIdFromLocation,
  locationUrl,
  removeRowsCreatedOverHttp,
  request,
  signInThroughApp,
} from "./helpers/http-session";

const PASSWORD = "Song-Pool-Http-Passw0rd!";
const DUPLICATE_ERROR = "This song is already in the pool";
const MEMBERS_ONLY_ERROR = "Only band members can add songs";
const URL_ERROR = "Link must be an http:// or https:// address without spaces, up to 2048 characters";
const REMOVE_ERROR = "You can only remove songs you added";
const UNEXPECTED_ERROR = "Could not add the song";
const UNEXPECTED_REMOVE_ERROR = "Could not remove the song";
const EMPTY_POOL = "No songs in the pool yet";
const INVITE_TOKEN = /\/invite\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
const TIMEOUT_MS = 30_000;

const createdEmails: string[] = [];
const createdBandIds: string[] = [];

type Jar = Map<string, string>;

afterEach(async () => {
  await removeRowsCreatedOverHttp(createdBandIds, createdEmails);
}, 20_000);

async function signIn(): Promise<Jar> {
  const jar: Jar = new Map<string, string>();
  await signInThroughApp(jar, `song-pool-http-${randomUUID()}@example.com`, PASSWORD, createdEmails);
  // Local GoTrue can issue JWTs whose `iat` is ahead of Postgres clock by a tick.
  await new Promise((resolve) => setTimeout(resolve, 1_100));
  return jar;
}

async function createBandOverHttp(jar: Jar, name: string): Promise<string> {
  const created = await request(jar, "/api/bands", { method: "POST", form: { name } });
  const bandId = bandIdFromLocation(created.location);
  if (!bandId) {
    throw new Error("band id is required");
  }
  createdBandIds.push(bandId);
  return bandId;
}

/** Signs in a new user and joins the band through the owner's invite link. */
async function joinAsMember(ownerJar: Jar, bandId: string): Promise<Jar> {
  await request(ownerJar, `/api/bands/${bandId}/invite`, { method: "POST", form: {} });
  const token = INVITE_TOKEN.exec(await bandPage(ownerJar, bandId))?.[1];
  if (token === undefined) {
    throw new Error("invite token is required");
  }
  const jar = await signIn();
  const joined = await request(jar, "/api/invites/join", { method: "POST", form: { token } });
  expect(bandIdFromLocation(joined.location)).toBe(bandId);
  return jar;
}

async function bandPage(jar: Jar, bandId: string): Promise<string> {
  const page = await request(jar, `/bands/${bandId}`);
  expect(page.status).toBe(200);
  return page.body;
}

function uniqueSong() {
  const id = randomUUID();
  return { title: `Title ${id}`, artist: `Artist ${id}`, url: `https://example.com/${id}` };
}

function postSong(jar: Jar, bandId: string, form: Record<string, string>) {
  return request(jar, `/api/bands/${bandId}/songs`, { method: "POST", form });
}

function postRemoval(jar: Jar, bandId: string, songId: string) {
  return request(jar, `/api/bands/${bandId}/songs/remove`, { method: "POST", form: { songId } });
}

/** Ids in the rendered remove forms. Island props are HTML-escaped, so they cannot match. */
function removableSongIds(page: string): string[] {
  return [...page.matchAll(/<input\b[^>]*\bname="songId"[^>]*>/g)].map(([input]) => {
    const id = /\bvalue="([^"]+)"/.exec(input)?.[1];
    if (id === undefined) {
      throw new Error("song id is required");
    }
    return id;
  });
}

/** Adds a song and reads its id from the author's remove form. The author must have no other song in the pool. */
async function addSongOverHttp(author: Jar, bandId: string) {
  const song = uniqueSong();
  expectAccepted(await postSong(author, bandId, song), bandId);
  const ids = removableSongIds(await bandPage(author, bandId));
  expect(ids).toHaveLength(1);
  return { ...song, id: ids[0] };
}

function expectAccepted(response: { status: number; location: string }, bandId: string): void {
  expect(response.status).toBe(302);
  const target = locationUrl(response.location);
  expect(target.pathname + target.search).toBe(`/bands/${bandId}`);
}

function expectError(
  response: { status: number; location: string },
  bandId: string,
  param: "songError" | "removeError",
  message: string,
): void {
  expect(response.status).toBe(302);
  const target = locationUrl(response.location);
  expect(target.pathname).toBe(`/bands/${bandId}`);
  expect([...target.searchParams]).toEqual([[param, message]]);
}

/** The page around the form for a new song and the pool, so an error can be found in exactly one place. */
function sections(page: string) {
  const [before, fromForm, ...otherForms] = page.split('<div id="song-form"');
  const [form, fromPool, ...otherPools] = fromForm.split('<div id="song-pool"');
  const [pool, settings, ...otherSettings] = fromPool.split("Band settings</h2>");
  expect([...otherForms, ...otherPools, ...otherSettings]).toEqual([]);
  return { before, form, pool, settings };
}

function expectSongError(response: { status: number; location: string }, bandId: string, message: string): void {
  expectError(response, bandId, "songError", message);
  // The fragment scrolls to the form, which is below the setlist.
  expect(locationUrl(response.location).hash).toBe("#song-form");
}

function expectRemoveError(response: { status: number; location: string }, bandId: string, message: string): void {
  expectError(response, bandId, "removeError", message);
  // The fragment scrolls to the pool, which is below the setlist.
  expect(locationUrl(response.location).hash).toBe("#song-pool");
}

describe("song pool http", { timeout: TIMEOUT_MS }, () => {
  it("shows a member's song to the whole band and lets only its author remove it", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner, "Song HTTP Member");
    const member = await joinAsMember(owner, bandId);
    expect(await bandPage(member, bandId)).toContain(EMPTY_POOL);

    const song = uniqueSong();
    expectAccepted(await postSong(member, bandId, song), bandId);

    const memberPage = await bandPage(member, bandId);
    const ownerPage = await bandPage(owner, bandId);
    for (const page of [memberPage, ownerPage]) {
      expect(page).toContain(song.title);
      expect(page).toContain(song.artist);
      expect(page).toContain(`href="${song.url}"`);
      expect(page).not.toContain(EMPTY_POOL);
    }
    const control = `aria-label="Remove ${song.title} by ${song.artist}"`;
    expect(memberPage).toContain(control);
    expect(ownerPage).not.toContain(control);
  });

  it("returns a duplicate as an error in the form for a new song, which is then open also on a phone", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner, "Song HTTP Duplicate");
    const song = uniqueSong();
    expectAccepted(await postSong(owner, bandId, song), bandId);
    expect(sections(await bandPage(owner, bandId)).form).toContain('aria-expanded="false"');

    const duplicate = await postSong(owner, bandId, { ...song, title: ` ${song.title.toUpperCase()} ` });
    expectSongError(duplicate, bandId, DUPLICATE_ERROR);

    const target = locationUrl(duplicate.location);
    const page = await request(owner, target.pathname + target.search);
    expect(page.status).toBe(200);
    const { before, form, pool, settings } = sections(page.body);
    // Island props repeat the message in an attribute, so only the text proves that the person sees it.
    expect(form).toContain(`${DUPLICATE_ERROR}</p>`);
    expect(form).toContain('aria-expanded="true"');
    expect(before).not.toContain(DUPLICATE_ERROR);
    expect(pool).not.toContain(DUPLICATE_ERROR);
    expect(settings).toContain("Invite link</h3>");
    expect(settings).not.toContain(DUPLICATE_ERROR);
  });

  it("returns a rejected link as a song error and does not store the song", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner, "Song HTTP Link");

    const rejected = await postSong(owner, bandId, { ...uniqueSong(), url: "javascript:alert(1)" });
    expectSongError(rejected, bandId, URL_ERROR);
    expect(await bandPage(owner, bandId)).toContain(EMPTY_POOL);
  });

  it("hides the database message for a malformed band id", async () => {
    const jar = await signIn();
    expectSongError(await postSong(jar, "not-a-band", uniqueSong()), "not-a-band", UNEXPECTED_ERROR);
    expect((await request(jar, "/bands/not-a-band")).status).toBe(404);
  });

  it("refuses a stranger's song and keeps the band page hidden", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner, "Song HTTP Stranger");
    const song = uniqueSong();
    expectAccepted(await postSong(owner, bandId, song), bandId);

    const stranger = await signIn();
    const refused = uniqueSong();
    expectSongError(await postSong(stranger, bandId, refused), bandId, MEMBERS_ONLY_ERROR);

    const strangerPage = await request(stranger, `/bands/${bandId}`);
    expect(strangerPage.status).toBe(404);
    expect(strangerPage.body).not.toContain(song.title);

    const ownerPage = await bandPage(owner, bandId);
    expect(ownerPage).toContain(song.title);
    expect(ownerPage).not.toContain(refused.title);
  });

  it("sends a signed-out request to sign-in and stores nothing", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner, "Song HTTP Signed Out");

    const refused = await postSong(new Map<string, string>(), bandId, uniqueSong());
    expect(refused.status).toBe(302);
    expect(locationUrl(refused.location).pathname).toBe("/auth/signin");
    expect(await bandPage(owner, bandId)).toContain(EMPTY_POOL);
  });

  it("lets the author remove a song, which then leaves the page", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner, "Song HTTP Remove");
    const member = await joinAsMember(owner, bandId);
    const kept = await addSongOverHttp(owner, bandId);
    const removed = await addSongOverHttp(member, bandId);

    expectAccepted(await postRemoval(member, bandId, removed.id), bandId);

    for (const jar of [member, owner]) {
      const page = await bandPage(jar, bandId);
      expect(page).not.toContain(removed.title);
      expect(page).toContain(kept.title);
    }
  });

  it("shows the remove control only to the song's author", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner, "Song HTTP Control");
    const member = await joinAsMember(owner, bandId);
    const song = await addSongOverHttp(member, bandId);
    const control = `aria-label="Remove ${song.title} by ${song.artist}"`;

    expect(await bandPage(member, bandId)).toContain(control);

    const ownerPage = await bandPage(owner, bandId);
    expect(ownerPage).toContain(song.title);
    expect(ownerPage).not.toContain(control);
    expect(removableSongIds(ownerPage)).toEqual([]);
  });

  it("refuses to remove someone else's song for the owner and another member", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner, "Song HTTP Foreign");
    const author = await joinAsMember(owner, bandId);
    const otherMember = await joinAsMember(owner, bandId);
    const song = await addSongOverHttp(author, bandId);

    for (const jar of [owner, otherMember]) {
      const refused = await postRemoval(jar, bandId, song.id);
      expectRemoveError(refused, bandId, REMOVE_ERROR);

      const target = locationUrl(refused.location);
      const { before, form, pool, settings } = sections((await request(jar, target.pathname + target.search)).body);
      expect(pool).toContain(REMOVE_ERROR);
      expect(before).not.toContain(REMOVE_ERROR);
      expect(form).not.toContain(REMOVE_ERROR);
      expect(settings).not.toContain(REMOVE_ERROR);
    }

    expect(removableSongIds(await bandPage(author, bandId))).toEqual([song.id]);
  });

  it("gives a malformed song id the same error and hides the database message for a malformed band id", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner, "Song HTTP Malformed");
    const song = await addSongOverHttp(owner, bandId);

    expectRemoveError(await postRemoval(owner, bandId, "not-a-song"), bandId, REMOVE_ERROR);
    expectRemoveError(await postRemoval(owner, "not-a-band", song.id), "not-a-band", UNEXPECTED_REMOVE_ERROR);

    expect(removableSongIds(await bandPage(owner, bandId))).toEqual([song.id]);
  });

  it("sends a signed-out removal to sign-in and removes nothing", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner, "Song HTTP Signed Out Removal");
    const song = await addSongOverHttp(owner, bandId);

    const refused = await postRemoval(new Map<string, string>(), bandId, song.id);
    expect(refused.status).toBe(302);
    expect(locationUrl(refused.location).pathname).toBe("/auth/signin");
    expect(removableSongIds(await bandPage(owner, bandId))).toEqual([song.id]);
  });
});
