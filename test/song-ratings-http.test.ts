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

const PASSWORD = "Song-Ratings-Http-Passw0rd!";
const MEMBERS_ONLY_ERROR = "Only band members can rate songs";
const SCORE_ERROR = "Rating must be 1–5";
const NOT_IN_ROUND_ERROR = "This song is not in the voting round";
const ENDED_ERROR = "This voting round has already ended";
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
  await signInThroughApp(jar, `song-ratings-http-${randomUUID()}@example.com`, PASSWORD, createdEmails);
  // Local GoTrue can issue JWTs whose `iat` is ahead of Postgres clock by a tick.
  await new Promise((resolve) => setTimeout(resolve, 1_100));
  return jar;
}

/** An owner, a member, and a pool of two songs, without a round. */
async function setUpBand(name: string) {
  const owner = await signIn();
  const created = await request(owner, "/api/bands", { method: "POST", form: { name } });
  const bandId = bandIdFromLocation(created.location);
  if (!bandId) {
    throw new Error("band id is required");
  }
  createdBandIds.push(bandId);

  await request(owner, `/api/bands/${bandId}/invite`, { method: "POST", form: {} });
  const token = INVITE_TOKEN.exec((await request(owner, `/bands/${bandId}`)).body)?.[1];
  if (token === undefined) {
    throw new Error("invite token is required");
  }
  const member = await signIn();
  const joined = await request(member, "/api/invites/join", { method: "POST", form: { token } });
  expect(bandIdFromLocation(joined.location)).toBe(bandId);

  for (const title of ["First", "Second"]) {
    const added = await request(owner, `/api/bands/${bandId}/songs`, {
      method: "POST",
      form: { title, artist: "Band", url: "https://www.example.com/song" },
    });
    expect(locationUrl(added.location).search).toBe("");
  }
  return { owner, member, bandId };
}

async function setUpRound(name: string) {
  const band = await setUpBand(name);
  const started = await request(band.owner, `/api/bands/${band.bandId}/voting-round`, { method: "POST", form: {} });
  expect(locationUrl(started.location).search).toBe("");
  const page = await ratePage(band.owner, band.bandId);
  // The ids reach the browser only as props of the rating screen.
  const roundId = /roundId&quot;:\[0,&quot;([0-9a-f-]{36})&quot;/.exec(page.body)?.[1];
  const songIds = [...page.body.matchAll(/&quot;id&quot;:\[0,&quot;([0-9a-f-]{36})&quot;\],&quot;title&quot;/g)].map(
    (match) => match[1],
  );
  if (roundId === undefined) {
    throw new Error("round id is required");
  }
  expect(songIds).toHaveLength(2);
  return { ...band, roundId, songIds };
}

function ratePage(jar: Jar, bandId: string) {
  return request(jar, `/bands/${bandId}/rate`);
}

async function rate(jar: Jar, bandId: string, form: Record<string, string>) {
  const response = await request(jar, `/api/bands/${bandId}/voting-round/rate`, { method: "POST", form });
  return { status: response.status, body: JSON.parse(response.body) as unknown };
}

function bandPage(jar: Jar, bandId: string) {
  return request(jar, `/bands/${bandId}`);
}

/** The text and the links of the strip above the list of people, which round-members-http.test.ts covers. */
async function roundStrip(jar: Jar, bandId: string): Promise<{ text: string; links: string[] }> {
  const page = await bandPage(jar, bandId);
  expect(page.status).toBe(200);
  expect(page.cacheControl).toBe("no-store");
  const strip = /<div id="voting-round"[\s\S]*?(?=<ul id="round-members"|<div id="song-pool")/.exec(page.body)?.[0];
  if (strip === undefined) {
    throw new Error("round strip is required");
  }
  return {
    // Button classes contain ">", so quoted attributes are skipped as a whole.
    text: strip
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, " ")
      .replace(/<(?:"[^"]*"|[^">])*>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
    links: [...strip.matchAll(/<a href="([^"]*)"/g)].map((match) => match[1]),
  };
}

function visibleText(page: string): string {
  return page
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ");
}

describe("song ratings http", { timeout: TIMEOUT_MS }, () => {
  it("saves ratings, counts the people who finished, and shows each person only their own progress", async () => {
    const { owner, member, bandId, roundId, songIds } = await setUpRound("Ratings HTTP Save");
    const [first, second] = songIds;
    const start = await ratePage(member, bandId);
    expect(start.status).toBe(200);
    expect(start.cacheControl).toBe("no-store");
    expect(visibleText(start.body)).toContain("2 songs left to rate");
    expect(visibleText(start.body)).toContain("Song 1 of 2");
    expect(visibleText(start.body)).toContain("Listen on example.com");

    expect(await rate(member, bandId, { roundId, songId: first, score: "1" })).toEqual({
      status: 200,
      body: { votedCount: 0, memberCount: 2, setlistReady: false },
    });
    expect(visibleText((await ratePage(member, bandId)).body)).toContain("1 song left to rate");
    expect(await rate(member, bandId, { roundId, songId: second, score: "5" })).toEqual({
      status: 200,
      body: { votedCount: 1, memberCount: 2, setlistReady: false },
    });

    const summary = visibleText((await ratePage(member, bandId)).body);
    expect(summary).toContain("All songs rated");
    expect(summary).toContain("Waiting for 1 more person.");
    const ownerText = visibleText((await ratePage(owner, bandId)).body);
    expect(ownerText).toContain("2 songs left to rate");
    expect(ownerText).not.toContain("Your rating:");

    await rate(owner, bandId, { roundId, songId: first, score: "3" });
    expect(await rate(owner, bandId, { roundId, songId: second, score: "4" })).toEqual({
      status: 200,
      body: { votedCount: null, memberCount: null, setlistReady: true },
    });
    expect(await rate(owner, bandId, { roundId, songId: second, score: "4" })).toEqual({
      status: 409,
      body: { error: ENDED_ERROR },
    });
  });

  it("leads each person from the band page to their next step, without anyone's scores", async () => {
    const { owner, member, bandId, roundId, songIds } = await setUpRound("Ratings HTTP Strip");
    const [first, second] = songIds;
    const links = [`/bands/${bandId}/rate`];
    // The whole text is compared, so a score, an average, or a member's cancel button would fail the test.
    const strip = (sentence: string, buttons: string) => ({ text: `Voting round is on ${sentence} ${buttons}`, links });

    const nobodyVoted = "2 songs · 0 of 2 people have voted";
    expect(await roundStrip(owner, bandId)).toEqual(strip(nobodyVoted, "Rate songs Cancel round"));
    expect(await roundStrip(member, bandId)).toEqual(strip(nobodyVoted, "Rate songs"));

    await rate(member, bandId, { roundId, songId: first, score: "4" });
    expect(await roundStrip(member, bandId)).toEqual(strip(`${nobodyVoted} · 1 song left for you`, "Continue rating"));
    expect(await roundStrip(owner, bandId)).toEqual(strip(nobodyVoted, "Rate songs Cancel round"));

    await rate(member, bandId, { roundId, songId: second, score: "5" });
    const oneVoted = "2 songs · 1 of 2 people have voted";
    expect(await roundStrip(member, bandId)).toEqual(strip(oneVoted, "See your ratings"));

    await rate(owner, bandId, { roundId, songId: first, score: "2" });
    expect(await roundStrip(owner, bandId)).toEqual(
      strip(`${oneVoted} · 1 song left for you`, "Continue rating Cancel round"),
    );

    const token = INVITE_TOKEN.exec((await bandPage(owner, bandId)).body)?.[1] ?? "";
    const latecomer = await signIn();
    await request(latecomer, "/api/invites/join", { method: "POST", form: { token } });
    expect(await roundStrip(latecomer, bandId)).toEqual(strip("2 songs · 1 of 3 people have voted", "Rate songs"));
    await rate(owner, bandId, { roundId, songId: second, score: "1" });
    expect(await roundStrip(owner, bandId)).toEqual(
      strip("2 songs · 2 of 3 people have voted", "See your ratings Cancel round"),
    );
  });

  it("keeps the band page out of the browser cache also without a round and for a stranger", async () => {
    const { member, bandId } = await setUpBand("Ratings HTTP No Store");
    expect(await roundStrip(member, bandId)).toEqual({ text: "", links: [] });

    const hidden = await bandPage(await signIn(), bandId);
    expect(hidden.status).toBe(404);
    expect(hidden.cacheControl).toBe("no-store");
  });

  it("refuses a wrong score, a song outside the round, and a stranger, and stores nothing", async () => {
    const { member, bandId, roundId, songIds } = await setUpRound("Ratings HTTP Refused");
    const [songId] = songIds;
    for (const score of ["0", "6", "2.5", "", "abc"]) {
      expect(await rate(member, bandId, { roundId, songId, score })).toEqual({
        status: 400,
        body: { error: SCORE_ERROR },
      });
    }
    expect(await rate(member, bandId, { roundId, songId })).toEqual({ status: 400, body: { error: SCORE_ERROR } });
    for (const otherId of [randomUUID(), "not-a-song"]) {
      expect(await rate(member, bandId, { roundId, songId: otherId, score: "3" })).toEqual({
        status: 400,
        body: { error: NOT_IN_ROUND_ERROR },
      });
    }
    const stranger = await signIn();
    for (const id of [bandId, "not-a-band"]) {
      expect(await rate(stranger, id, { roundId, songId, score: "3" })).toEqual({
        status: 400,
        body: { error: MEMBERS_ONLY_ERROR },
      });
    }

    expect(visibleText((await ratePage(member, bandId)).body)).toContain("2 songs left to rate");
  });

  it("refuses a rating after the round was cancelled and explains that no round is on", async () => {
    const { owner, member, bandId, roundId, songIds } = await setUpRound("Ratings HTTP Ended");
    await request(owner, `/api/bands/${bandId}/voting-round/cancel`, { method: "POST", form: { roundId } });

    for (const staleId of [roundId, "not-a-round"]) {
      expect(await rate(member, bandId, { roundId: staleId, songId: songIds[0], score: "3" })).toEqual({
        status: 409,
        body: { error: ENDED_ERROR },
      });
    }

    const page = await ratePage(member, bandId);
    expect(page.status).toBe(200);
    expect(page.cacheControl).toBe("no-store");
    expect(visibleText(page.body)).toContain("No voting round right now");
    expect(visibleText(page.body)).toContain("Back to Ratings HTTP Ended");
    expect(page.body).toContain(`href="/bands/${bandId}"`);
  });

  it("hides the round from a stranger", async () => {
    const { bandId } = await setUpRound("Ratings HTTP Stranger");
    const stranger = await signIn();

    for (const id of [bandId, randomUUID(), "not-a-band"]) {
      const page = await ratePage(stranger, id);
      expect(page.status).toBe(404);
      expect(visibleText(page.body)).toContain("Not found");
      expect(page.body).not.toContain("Ratings HTTP Stranger");
      expect(page.body).not.toContain("roundId");
    }
  });

  it("refuses a signed-out rating and sends the page to sign-in", async () => {
    const { member, bandId, roundId, songIds } = await setUpRound("Ratings HTTP Signed Out");
    const nobody: Jar = new Map<string, string>();

    expect((await rate(nobody, bandId, { roundId, songId: songIds[0], score: "3" })).status).toBe(401);
    const page = await ratePage(nobody, bandId);
    expect(page.status).toBe(302);
    expect(locationUrl(page.location).pathname).toBe("/auth/signin");
    expect(visibleText((await ratePage(member, bandId)).body)).toContain("2 songs left to rate");
  });
});
