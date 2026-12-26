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

const PASSWORD = "Round-Members-Http-Passw0rd!";
const OWNER_ONLY_ERROR = "Only the owner can skip someone else";
const MEMBERS_ONLY_ERROR = "Only band members can skip a voting round";
const RETURN_ERROR = "Only band members can vote in this round";
const LAST_VOTER_ERROR = "Someone has to vote in this round";
const ALREADY_VOTED_ERROR = "This person has already voted";
const NOT_VOTING_ERROR = "You are not voting in this round";
const ENDED_ERROR = "This voting round has already ended";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const TIMEOUT_MS = 30_000;

const createdEmails: string[] = [];
const createdBandIds: string[] = [];

type Jar = Map<string, string>;

afterEach(async () => {
  await removeRowsCreatedOverHttp(createdBandIds, createdEmails);
}, 20_000);

async function signIn(name: string): Promise<Jar> {
  const jar: Jar = new Map<string, string>();
  await signInThroughApp(jar, `round-members-http-${randomUUID()}@example.com`, PASSWORD, createdEmails, name);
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

/** The owner Anna and the member Kuba in a running round of two songs. */
async function setUpRound(bandName: string) {
  const owner = await signIn("Anna");
  const bandId = bandIdFromLocation((await post(owner, "/api/bands", { name: bandName })).location);
  if (!bandId) throw new Error("band id is required");
  createdBandIds.push(bandId);
  const bandPath = `/bands/${bandId}`;

  await post(owner, `/api${bandPath}/invite`);
  const token = found(new RegExp(`/invite/(${UUID})`), (await request(owner, bandPath)).body);
  const member = await signIn("Kuba");
  await post(member, "/api/invites/join", { token });
  for (const title of ["First", "Second"]) {
    await post(owner, `/api${bandPath}/songs`, { title, artist: "Band", url: "https://www.example.com/song" });
  }
  await post(owner, `/api${bandPath}/voting-round`);

  // The ids reach the browser only as props of the islands.
  const ratePage = (await request(owner, `${bandPath}/rate`)).body;
  const roundId = found(new RegExp(`roundId&quot;:\\[0,&quot;(${UUID})`), ratePage);
  const songIds = [
    ...ratePage.matchAll(new RegExp(`&quot;id&quot;:\\[0,&quot;(${UUID})&quot;\\],&quot;title`, "g")),
  ].map((match) => match[1]);
  expect(songIds).toHaveLength(2);
  const ownerPage = (await request(owner, bandPath)).body;
  const idOf = (name: string) =>
    found(new RegExp(`&quot;id&quot;:\\[0,&quot;(${UUID})&quot;\\],&quot;name&quot;:\\[0,&quot;${name}`), ownerPage);
  return { owner, member, bandPath, roundId, songIds, ownerId: idOf("Anna"), memberId: idOf("Kuba") };
}

function text(html: string): string {
  return (
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, " ")
      // Button classes contain ">", so quoted attributes are skipped as a whole.
      .replace(/<(?:"[^"]*"|[^">])*>/g, " ")
      .replace(/&#(39|x27);/g, "'")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/** All the text of the strip: the summary, the buttons, and the people. */
async function strip(jar: Jar, bandPath: string): Promise<string> {
  const { body } = await request(jar, bandPath);
  return text(found(/(<div id="voting-round"[\s\S]*?)(?=<div id="song-pool")/, body));
}

/** The error a refusal shows on the band page, or `null` after a save. */
function outcome(response: { status: number; location: string }, bandPath: string): string | null {
  expect(response.status).toBe(302);
  const target = locationUrl(response.location);
  expect(target.pathname).toBe(bandPath);
  return target.searchParams.get("roundError");
}

describe("round members http", { timeout: TIMEOUT_MS }, () => {
  it("shows who has voted, lets the owner skip a member, and the member come back", async () => {
    const { owner, member, bandPath, roundId, songIds, memberId } = await setUpRound("Members HTTP Skip");
    // The whole text is compared, so a rating or a wrong button would fail the test.
    expect(await strip(owner, bandPath)).toBe(
      "Voting round is on 2 songs · 0 of 2 people have voted Rate songs Cancel round " +
        "Anna You · Owner Not voted yet I'm not voting Kuba Not voted yet Skip",
    );
    expect(await strip(member, bandPath)).toBe(
      "Voting round is on 2 songs · 0 of 2 people have voted Rate songs " +
        "Anna Owner Not voted yet Kuba You Not voted yet I'm not voting",
    );

    await post(member, `/api${bandPath}/voting-round/rate`, { roundId, songId: songIds[0], score: "4" });
    expect(
      outcome(await post(owner, `/api${bandPath}/voting-round/skip`, { roundId, userId: memberId }), bandPath),
    ).toBe(null);

    expect(await strip(owner, bandPath)).toBe(
      "Voting round is on 2 songs · 0 of 1 person has voted Rate songs Cancel round " +
        "Anna You · Owner Not voted yet Kuba Not voting",
    );
    expect(await strip(member, bandPath)).toBe(
      "Voting round is on 2 songs · 0 of 1 person has voted You're not voting in this round Vote in this round " +
        "Anna Owner Not voted yet Kuba You Not voting",
    );
    const skippedPage = await request(member, `${bandPath}/rate`);
    expect(skippedPage.status).toBe(200);
    expect(text(skippedPage.body)).toContain("You're not voting in this round");
    expect(text(skippedPage.body)).not.toContain("left to rate");
    const refused = await post(member, `/api${bandPath}/voting-round/rate`, {
      roundId,
      songId: songIds[1],
      score: "5",
    });
    expect(refused.status).toBe(400);
    expect(JSON.parse(refused.body)).toEqual({ error: NOT_VOTING_ERROR });

    const returned = await post(member, `/api${bandPath}/voting-round/return`, { roundId, from: "rate" });
    expect(locationUrl(returned.location).pathname).toBe(`${bandPath}/rate`);
    // The rating given before the skip is still there.
    expect(text((await request(member, `${bandPath}/rate`)).body)).toContain("1 song left to rate");
  });

  it("lets a member leave the round and offers no skip for the last one voting or a finished one", async () => {
    const { owner, member, bandPath, roundId, songIds, ownerId, memberId } = await setUpRound("Members HTTP Leave");
    const skip = (jar: Jar, userId: string) => post(jar, `/api${bandPath}/voting-round/skip`, { roundId, userId });

    expect(outcome(await skip(member, memberId), bandPath)).toBeNull();
    expect(outcome(await skip(owner, ownerId), bandPath)).toBe(LAST_VOTER_ERROR);
    expect(outcome(await post(member, `/api${bandPath}/voting-round/return`, { roundId }), bandPath)).toBeNull();

    for (const songId of songIds) {
      await post(member, `/api${bandPath}/voting-round/rate`, { roundId, songId, score: "3" });
    }
    expect(outcome(await skip(owner, memberId), bandPath)).toBe(ALREADY_VOTED_ERROR);
    expect(await strip(owner, bandPath)).toBe(
      "Voting round is on 2 songs · 1 of 2 people have voted Rate songs Cancel round " +
        "Anna You · Owner Not voted yet I'm not voting Kuba Voted",
    );
  });

  it("refuses a member acting for the owner, a stranger, an old round, and a signed-out person", async () => {
    const { owner, member, bandPath, roundId, ownerId, memberId } = await setUpRound("Members HTTP Refused");
    const before = await strip(owner, bandPath);
    const stranger = await signIn("Stranger");
    const skipPath = `/api${bandPath}/voting-round/skip`;
    const returnPath = `/api${bandPath}/voting-round/return`;

    expect(outcome(await post(member, skipPath, { roundId, userId: ownerId }), bandPath)).toBe(OWNER_ONLY_ERROR);
    expect(outcome(await post(stranger, skipPath, { roundId, userId: memberId }), bandPath)).toBe(MEMBERS_ONLY_ERROR);
    expect(outcome(await post(stranger, returnPath, { roundId }), bandPath)).toBe(RETURN_ERROR);
    expect(outcome(await post(owner, skipPath, { roundId: randomUUID(), userId: memberId }), bandPath)).toBe(
      ENDED_ERROR,
    );
    expect(outcome(await post(owner, returnPath, {}), bandPath)).toBe(ENDED_ERROR);
    for (const path of [skipPath, returnPath]) {
      const signedOut = await post(new Map<string, string>(), path, { roundId, userId: memberId });
      expect(locationUrl(signedOut.location).pathname).toBe("/auth/signin");
    }

    expect(await strip(owner, bandPath)).toBe(before);
  });
});
