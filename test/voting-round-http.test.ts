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

const PASSWORD = "Voting-Round-Http-Passw0rd!";
const START_OWNER_ONLY_ERROR = "Only the owner can start a voting round";
const ALREADY_ON_ERROR = "A voting round is already on";
const NOT_READY_ERROR = "To start, the pool needs at least 2 songs and the band at least 2 people";
const CANCEL_OWNER_ONLY_ERROR = "Only the owner can cancel the voting round";
const ENDED_ERROR = "This voting round has already ended";
const SIZE_LOCKED_ERROR = "Setlist size cannot change during a voting round";
const SONG_IN_ROUND_ERROR = "This song is in the voting round. You can remove it when the round ends";
const ROUND_ON = "Voting round is on";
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
  await signInThroughApp(jar, `voting-round-http-${randomUUID()}@example.com`, PASSWORD, createdEmails);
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

async function addSongs(jar: Jar, bandId: string, titles: string[]): Promise<void> {
  for (const title of titles) {
    const added = await request(jar, `/api/bands/${bandId}/songs`, {
      method: "POST",
      form: { title, artist: "Band", url: "https://example.com/song" },
    });
    expect(locationUrl(added.location).search).toBe("");
  }
}

async function bandPage(jar: Jar, bandId: string, search = ""): Promise<string> {
  const page = await request(jar, `/bands/${bandId}${search}`);
  expect(page.status).toBe(200);
  return page.body;
}

async function dashboardText(jar: Jar): Promise<string> {
  const page = await request(jar, "/dashboard");
  expect(page.status).toBe(200);
  return visibleText(page.body);
}

function start(jar: Jar, bandId: string) {
  return request(jar, `/api/bands/${bandId}/voting-round`, { method: "POST", form: {} });
}

function cancel(jar: Jar, bandId: string, roundId: string) {
  return request(jar, `/api/bands/${bandId}/voting-round/cancel`, { method: "POST", form: { roundId } });
}

function visibleText(page: string): string {
  return page
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ");
}

/** The round id reaches the browser only as a prop of the cancel button. */
function roundIdOnPage(page: string): string | undefined {
  return /roundId&quot;:\[0,&quot;([0-9a-f-]{36})&quot;/.exec(page)?.[1];
}

function startButtons(page: string): string[] {
  return [...page.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)]
    .map((match) => match[0])
    .filter((button) => button.includes("Start voting round"));
}

/** The only start on the page. */
function startButton(page: string): string {
  const buttons = startButtons(page);
  expect(buttons).toHaveLength(1);
  return buttons[0];
}

/** The text of the "Setlist size" row. */
function sizeRow(page: string): string {
  const row = /<div id="setlist-size"[\s\S]*?(?=<div id="invite-link-row")/.exec(page)?.[0];
  if (row === undefined) {
    throw new Error("setlist size row is required");
  }
  return visibleText(row);
}

function expectRedirect(response: { status: number; location: string }, bandId: string, params: [string, string][]) {
  expect(response.status).toBe(302);
  const target = locationUrl(response.location);
  expect(target.pathname).toBe(`/bands/${bandId}`);
  expect([...target.searchParams]).toEqual(params);
}

async function setUpBand(name: string) {
  const owner = await signIn();
  const bandId = await createBandOverHttp(owner, name);
  const member = await joinAsMember(owner, bandId);
  await addSongs(owner, bandId, ["First", "Second"]);
  return { owner, member, bandId };
}

describe("voting round http", { timeout: TIMEOUT_MS }, () => {
  it("shows a started round to the owner and a member, and takes it away after a cancel", async () => {
    const { owner, member, bandId } = await setUpBand("Round HTTP Start");
    expect(startButton(await bandPage(owner, bandId))).not.toMatch(/\sdisabled=""/);
    expect(visibleText(await bandPage(member, bandId))).not.toContain("Voting round");
    for (const jar of [owner, member]) {
      const dashboard = await dashboardText(jar);
      expect(dashboard).toContain("No voting round");
      expect(dashboard).not.toContain("Voting");
      expect(dashboard).not.toContain("waiting for");
    }

    expectRedirect(await start(owner, bandId), bandId, []);

    const ownerPage = await bandPage(owner, bandId);
    const memberPage = await bandPage(member, bandId);
    for (const page of [ownerPage, memberPage]) {
      expect(visibleText(page)).toContain(ROUND_ON);
      expect(visibleText(page)).toContain("2 songs · 0 of 2 people have voted");
      expect(startButtons(page)).toHaveLength(0);
    }
    expect(visibleText(ownerPage)).toContain("Cancel round");
    expect(visibleText(memberPage)).not.toContain("Cancel round");
    for (const jar of [owner, member]) {
      const dashboard = await dashboardText(jar);
      expect(dashboard).toContain("Round HTTP Start is waiting for your ratings.");
      expect(dashboard).toContain("2 songs to rate.");
      expect(dashboard).not.toContain("already voted");
      expect(dashboard).not.toContain("No voting round");
      expect((await request(jar, "/dashboard")).body).toContain(`href="/bands/${bandId}/rate"`);
    }

    expectRedirect(await cancel(owner, bandId, roundIdOnPage(ownerPage) ?? ""), bandId, []);

    expect(visibleText(await bandPage(member, bandId))).not.toContain("Voting round");
    const dashboard = await dashboardText(member);
    expect(dashboard).toContain("No voting round");
    expect(dashboard).not.toContain("Voting");
    expect(dashboard).not.toContain("waiting for");
    expect(startButton(await bandPage(owner, bandId))).not.toMatch(/\sdisabled=""/);
  });

  it("disables the start and explains why, once, when the band is too small", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner, "Round HTTP Small");
    // The form for a new song has a button with the same text, so only the link counts. Its classes contain ">".
    expect(await bandPage(owner, bandId)).toMatch(/<a href="#song-form"(?:"[^"]*"|[^">])*>\s*Add a song\s*<\/a>/);
    await addSongs(owner, bandId, ["First", "Second"]);
    const before = await bandPage(owner, bandId);
    expect(startButton(before)).toMatch(/\sdisabled=""/);
    // Only the missing condition gets a link.
    expect(before).toContain('href="#invite-link-row"');
    expect(before).toContain('id="invite-link-row"');
    expect(before).not.toContain('href="#song-form"');

    const refused = await start(owner, bandId);

    expectRedirect(refused, bandId, [["roundError", NOT_READY_ERROR]]);
    const page = await bandPage(owner, bandId, locationUrl(refused.location).search);
    expect(visibleText(page).split(NOT_READY_ERROR)).toHaveLength(2);
    expect(visibleText(page)).not.toContain(ROUND_ON);
  });

  it("refuses a member, a stranger, a second start, and an outdated cancel", async () => {
    const { owner, member, bandId } = await setUpBand("Round HTTP Refused");
    const stranger = await signIn();
    for (const jar of [member, stranger]) {
      expectRedirect(await start(jar, bandId), bandId, [["roundError", START_OWNER_ONLY_ERROR]]);
    }
    const memberPage = await bandPage(member, bandId, `?roundError=${encodeURIComponent(START_OWNER_ONLY_ERROR)}`);
    expect(visibleText(memberPage)).toContain(START_OWNER_ONLY_ERROR);
    expect(startButtons(memberPage)).toHaveLength(0);

    await start(owner, bandId);
    expectRedirect(await start(owner, bandId), bandId, [["roundError", ALREADY_ON_ERROR]]);
    const roundId = roundIdOnPage(await bandPage(owner, bandId)) ?? "";
    for (const jar of [member, stranger]) {
      expectRedirect(await cancel(jar, bandId, roundId), bandId, [["roundError", CANCEL_OWNER_ONLY_ERROR]]);
    }
    for (const staleId of [randomUUID(), "not-a-round", ""]) {
      expectRedirect(await cancel(owner, bandId, staleId), bandId, [["roundError", ENDED_ERROR]]);
    }
    expect(roundIdOnPage(await bandPage(owner, bandId))).toBe(roundId);
  });

  it("locks the setlist size and the drawn songs, and shows the locked removals only to their author", async () => {
    const { owner, member, bandId } = await setUpBand("Round HTTP Locks");
    await addSongs(owner, bandId, ["3", "4", "5", "6", "7", "8", "9", "10", "11", "12"]);
    const sizeForm = /<input\b[^>]*\bname="size"/;
    const lockedRemovals = (page: string) =>
      page.match(/<button\b[^>]*aria-label="Remove [^>]*aria-disabled="true"/g) ?? [];
    const before = await bandPage(owner, bandId);
    expect(before).toMatch(sizeForm);
    expect(lockedRemovals(before)).toHaveLength(0);

    await start(owner, bandId);

    const page = await bandPage(owner, bandId);
    expect(page).not.toMatch(sizeForm);
    expect(sizeRow(page)).toContain("You can change this when the voting round ends");
    expect(lockedRemovals(page)).toHaveLength(10);
    const memberPage = await bandPage(member, bandId);
    expect(visibleText(memberPage)).not.toContain("You can change this");
    expect(visibleText(memberPage)).toContain("Top 3 songs from each round make the setlist");
    // The whole band may know the drawn songs, but the member added none of them, so there is no removal to lock.
    expect(memberPage).not.toContain('aria-label="Remove ');

    const size = await request(owner, `/api/bands/${bandId}/setlist-size`, { method: "POST", form: { size: "5" } });
    expectRedirect(size, bandId, [["sizeError", SIZE_LOCKED_ERROR]]);
    const sizePage = await bandPage(owner, bandId, locationUrl(size.location).search);
    expect(sizeRow(sizePage)).toContain(SIZE_LOCKED_ERROR);
    expect(sizeRow(sizePage)).toContain("3 songs");

    const songIds = new Set(
      [...before.matchAll(/songId&quot;:\[0,&quot;([0-9a-f-]{36})&quot;/g)].map((match) => match[1]),
    );
    expect(songIds.size).toBe(12);
    const refusals: (string | null)[] = [];
    for (const songId of songIds) {
      const removed = await request(owner, `/api/bands/${bandId}/songs/remove`, { method: "POST", form: { songId } });
      refusals.push(locationUrl(removed.location).searchParams.get("removeError"));
    }
    expect(refusals.filter((message) => message === SONG_IN_ROUND_ERROR)).toHaveLength(10);
    expect(refusals.filter((message) => message === null)).toHaveLength(2);
  });

  it("hides the database message for a malformed band id", async () => {
    const jar = await signIn();
    expectRedirect(await start(jar, "not-a-band"), "not-a-band", [["roundError", "Could not start the voting round"]]);
    expectRedirect(await cancel(jar, "not-a-band", randomUUID()), "not-a-band", [
      ["roundError", "Could not cancel the voting round"],
    ]);
  });

  it("sends a signed-out request to sign-in and changes nothing", async () => {
    const { owner, bandId } = await setUpBand("Round HTTP Signed Out");
    const nobody: Jar = new Map<string, string>();

    expect(locationUrl((await start(nobody, bandId)).location).pathname).toBe("/auth/signin");
    expect(visibleText(await bandPage(owner, bandId))).not.toContain(ROUND_ON);

    await start(owner, bandId);
    const roundId = roundIdOnPage(await bandPage(owner, bandId)) ?? "";
    expect(locationUrl((await cancel(nobody, bandId, roundId)).location).pathname).toBe("/auth/signin");
    expect(visibleText(await bandPage(owner, bandId))).toContain(ROUND_ON);
  });
});
