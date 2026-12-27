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

const PASSWORD = "Setlist-Http-Passw0rd!";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const ENDED_ERROR = "This voting round has already ended";
/** During the first round, which takes the place of the next step. */
const NO_SETLIST = { text: "", links: [] };
const NEXT_STEP_OF_OWNER = {
  text: "No setlist yet Draw up to 10 random songs from the pool for the band to rate Start voting round",
  links: [],
};
const NEXT_STEP_OF_MEMBER = {
  text:
    "No setlist yet The setlist appears here after a voting round, which the owner starts. " +
    "You can add songs to the pool at any time.",
  links: [],
};
const TIMEOUT_MS = 30_000;

const createdEmails: string[] = [];
const createdBandIds: string[] = [];

type Jar = Map<string, string>;
/** Scores by song title. */
type Scores = Record<string, number>;

afterEach(async () => {
  await removeRowsCreatedOverHttp(createdBandIds, createdEmails);
}, 20_000);

async function signIn(name?: string): Promise<Jar> {
  const jar: Jar = new Map<string, string>();
  await signInThroughApp(jar, `setlist-http-${randomUUID()}@example.com`, PASSWORD, createdEmails, name);
  // Local GoTrue can issue JWTs whose `iat` is ahead of Postgres clock by a tick.
  await new Promise((resolve) => setTimeout(resolve, 1_100));
  return jar;
}

function post(jar: Jar, path: string, form: Record<string, string> = {}) {
  return request(jar, path, { method: "POST", form });
}

function found(pattern: RegExp, body: string): string {
  const value = pattern.exec(body)?.[1];
  if (value === undefined) throw new Error(`${pattern.source} is required`);
  return value;
}

/** The owner Anna, the member Kuba, and a pool of four songs, without a round. The setlist size stays at its default, 3. */
async function setUpBand(name: string) {
  const owner = await signIn("Anna");
  const bandId = bandIdFromLocation((await post(owner, "/api/bands", { name })).location);
  if (!bandId) throw new Error("band id is required");
  createdBandIds.push(bandId);
  const bandPath = `/bands/${bandId}`;

  await post(owner, `/api${bandPath}/invite`);
  const token = found(new RegExp(`/invite/(${UUID})`), (await request(owner, bandPath)).body);
  const member = await signIn("Kuba");
  const joined = await post(member, "/api/invites/join", { token });
  expect(bandIdFromLocation(joined.location)).toBe(bandId);

  for (const title of ["Alpha", "Bravo", "Charlie", "Delta"]) {
    const added = await post(owner, `/api${bandPath}/songs`, {
      title,
      artist: `${title} Band`,
      url: `https://www.example.com/${title.toLowerCase()}`,
    });
    expect(locationUrl(added.location).search).toBe("");
  }
  return { owner, member, bandPath };
}

/** Starts a round of the whole pool and returns two ways to rate its songs: one with its answer, or many. */
async function startRound(owner: Jar, bandPath: string) {
  const started = await post(owner, `/api${bandPath}/voting-round`);
  expect(locationUrl(started.location).search).toBe("");
  // The ids reach the browser only as props of the rating screen.
  const { body } = await request(owner, `${bandPath}/rate`);
  const roundId = found(new RegExp(`roundId&quot;:\\[0,&quot;(${UUID})`), body);
  const songIds = new Map(
    [
      ...body.matchAll(
        new RegExp(`&quot;id&quot;:\\[0,&quot;(${UUID})&quot;\\],&quot;title&quot;:\\[0,&quot;(\\w+)&quot;`, "g"),
      ),
    ].map((match) => [match[2], match[1]]),
  );
  expect(songIds.size).toBe(4);

  async function rateOne(jar: Jar, title: string, score: number) {
    const songId = songIds.get(title) ?? "";
    const rated = await post(jar, `/api${bandPath}/voting-round/rate`, { roundId, songId, score: String(score) });
    return { status: rated.status, body: JSON.parse(rated.body) as unknown };
  }
  async function rate(jar: Jar, scores: Scores): Promise<void> {
    for (const [title, score] of Object.entries(scores)) {
      expect((await rateOne(jar, title, score)).status).toBe(200);
    }
  }
  return { rate, rateOne };
}

function text(html: string): string {
  return (
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, " ")
      // Button classes contain ">", so quoted attributes are skipped as a whole.
      .replace(/<(?:"[^"]*"|[^">])*>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/** All the text and links of the setlist region, with the date replaced, because it depends on the day of the run. */
async function setlistRegion(jar: Jar, bandPath: string): Promise<{ text: string; links: string[] }> {
  const page = await request(jar, bandPath);
  expect(page.status).toBe(200);
  const region = found(/(<div id="setlist"[\s\S]*?)(?=<div id="pool-header")/, page.body);
  return {
    text: text(region).replace(/[A-Z][a-z]{2} \d{1,2}, \d{4}/, "DATE"),
    links: [...region.matchAll(/<a href="([^"]*)"/g)].map((match) => match[1]),
  };
}

async function startButtonCount(jar: Jar, bandPath: string): Promise<number> {
  return text((await request(jar, bandPath)).body).split("Start voting round").length - 1;
}

async function dashboardText(jar: Jar): Promise<string> {
  const page = await request(jar, "/dashboard");
  expect(page.status).toBe(200);
  expect(page.cacheControl).toBe("no-store");
  return text(page.body);
}

// The whole text is compared, so a score or an average would fail the test.
const CHARLIE_ALPHA_DELTA = {
  text:
    "Rehearsal setlist 3 songs · DATE 1 Charlie Charlie Band example.com " +
    "2 Alpha Alpha Band example.com 3 Delta Delta Band example.com",
  links: ["https://www.example.com/charlie", "https://www.example.com/alpha", "https://www.example.com/delta"],
};

describe("setlist http", { timeout: TIMEOUT_MS }, () => {
  it("shows the owner and a member the same setlist once the first round is finished", async () => {
    const { owner, member, bandPath } = await setUpBand("Band HTTP First");
    expect(await setlistRegion(owner, bandPath)).toEqual(NEXT_STEP_OF_OWNER);
    expect(await setlistRegion(member, bandPath)).toEqual(NEXT_STEP_OF_MEMBER);
    expect(await startButtonCount(owner, bandPath)).toBe(1);

    const { rate, rateOne } = await startRound(owner, bandPath);
    await rate(owner, { Alpha: 4, Bravo: 1, Charlie: 5, Delta: 2 });
    await rate(member, { Alpha: 3, Bravo: 2, Charlie: 5 });
    for (const jar of [owner, member]) {
      expect(await setlistRegion(jar, bandPath)).toEqual(NO_SETLIST);
      expect(await startButtonCount(jar, bandPath)).toBe(0);
      expect(await dashboardText(jar)).not.toContain("Setlist ready");
    }
    expect(await dashboardText(owner)).toContain("Voting, waiting for Kuba");
    expect(await dashboardText(member)).toContain(
      "Band HTTP First is waiting for your ratings. 1 song to rate. Anna has already voted.",
    );

    expect(await rateOne(member, "Delta", 3)).toEqual({
      status: 200,
      body: { votedCount: null, memberCount: null, setlistReady: true },
    });
    expect(await rateOne(member, "Delta", 3)).toEqual({ status: 409, body: { error: ENDED_ERROR } });
    for (const jar of [owner, member]) {
      expect(await setlistRegion(jar, bandPath)).toEqual(CHARLIE_ALPHA_DELTA);
      expect(text((await request(jar, bandPath)).body)).not.toContain("Voting round is on");
      const dashboard = await dashboardText(jar);
      expect(dashboard).toContain("Setlist ready");
      expect(dashboard).not.toContain("Voting");
      expect(dashboard).not.toContain("waiting for");
    }
    expect(await startButtonCount(owner, bandPath)).toBe(1);
    expect(await startButtonCount(member, bandPath)).toBe(0);
  });

  it("keeps the previous setlist during the next round and hides everything from a stranger", async () => {
    const { owner, member, bandPath } = await setUpBand("Band HTTP Next");
    const { rate: rateFirst } = await startRound(owner, bandPath);
    await rateFirst(owner, { Alpha: 4, Bravo: 1, Charlie: 5, Delta: 2 });
    await rateFirst(member, { Alpha: 3, Bravo: 2, Charlie: 5, Delta: 3 });

    const { rate: rateNext } = await startRound(owner, bandPath);
    await rateNext(owner, { Alpha: 1, Bravo: 5, Charlie: 1, Delta: 4 });
    for (const jar of [owner, member]) {
      expect(await setlistRegion(jar, bandPath)).toEqual(CHARLIE_ALPHA_DELTA);
      expect(text((await request(jar, bandPath)).body)).toContain("Voting round is on");
      expect(await startButtonCount(jar, bandPath)).toBe(0);
      expect(await dashboardText(jar)).not.toContain("Setlist ready");
    }
    expect(await dashboardText(owner)).toContain("Voting, waiting for Kuba");
    expect(await dashboardText(member)).toContain(
      "Band HTTP Next is waiting for your ratings. 4 songs to rate. Anna has already voted.",
    );

    const stranger = await signIn();
    const hidden = await request(stranger, bandPath);
    expect(hidden.status).toBe(404);
    expect(hidden.body).not.toContain("Rehearsal setlist");
    expect(hidden.body).not.toContain("Charlie");
    const dashboard = await dashboardText(stranger);
    expect(dashboard).not.toContain("Setlist ready");
    expect(dashboard).not.toContain("Voting");
    expect(dashboard).not.toContain("waiting for");
  });
});
