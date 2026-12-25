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

const PASSWORD = "Setlist-Size-Http-Passw0rd!";
const RANGE_ERROR = "Setlist size must be 1–10 songs";
const OWNER_ONLY_ERROR = "Only the owner can change the setlist size";
const UNEXPECTED_ERROR = "Could not save the setlist size";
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
  await signInThroughApp(jar, `setlist-size-http-${randomUUID()}@example.com`, PASSWORD, createdEmails);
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

function postSize(jar: Jar, bandId: string, size: string) {
  return request(jar, `/api/bands/${bandId}/setlist-size`, { method: "POST", form: { size } });
}

/** The size in the owner's form, or `undefined` when the page has no such form. */
function sizeInForm(page: string): string | undefined {
  const input = /<input\b[^>]*\bname="size"[^>]*>/.exec(page)?.[0];
  return input === undefined ? undefined : /\bvalue="([^"]*)"/.exec(input)?.[1];
}

function visibleText(page: string): string {
  return page.replace(/<[^>]*>/g, "").replace(/\s+/g, " ");
}

function expectSaved(response: { status: number; location: string }, bandId: string): void {
  expect(response.status).toBe(302);
  const target = locationUrl(response.location);
  expect(target.pathname + target.search + target.hash).toBe(`/bands/${bandId}?sizeSaved=1#setlist-size`);
}

function expectSizeError(response: { status: number; location: string }, bandId: string, message: string): void {
  expect(response.status).toBe(302);
  const target = locationUrl(response.location);
  expect(target.pathname).toBe(`/bands/${bandId}`);
  expect([...target.searchParams]).toEqual([["sizeError", message]]);
  // The fragment scrolls a phone to the card, which is below the pool.
  expect(target.hash).toBe("#setlist-size");
}

describe("setlist size http", { timeout: TIMEOUT_MS }, () => {
  it("saves the owner's size and shows it to a member, who gets no form", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner, "Size HTTP Save");
    const member = await joinAsMember(owner, bandId);
    expect(sizeInForm(await bandPage(owner, bandId))).toBe("3");
    expect(visibleText(await bandPage(member, bandId))).toContain("Top 3 songs from each round make the setlist");

    expectSaved(await postSize(owner, bandId, "5"), bandId);

    expect(sizeInForm(await bandPage(owner, bandId))).toBe("5");
    const memberPage = await bandPage(member, bandId);
    expect(visibleText(memberPage)).toContain("Top 5 songs from each round make the setlist");
    expect(sizeInForm(memberPage)).toBeUndefined();

    const confirmation = "Setlist size saved: 5 songs";
    expect((await request(owner, `/bands/${bandId}?sizeSaved=1`)).body).toContain(confirmation);
    expect((await request(member, `/bands/${bandId}?sizeSaved=1`)).body).not.toContain(confirmation);

    expectSaved(await postSize(owner, bandId, "1"), bandId);
    expect(visibleText(await bandPage(member, bandId))).toContain("The top song from each round makes the setlist");
  });

  it("returns a size outside the rule as an error in the setlist card and keeps the saved size", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner, "Size HTTP Range");

    for (const size of ["0", "11", "99999999999", "2.5", "", "abc"]) {
      expectSizeError(await postSize(owner, bandId, size), bandId, RANGE_ERROR);
    }

    const target = locationUrl((await postSize(owner, bandId, "11")).location);
    const page = await request(owner, target.pathname + target.search);
    expect(page.status).toBe(200);
    expect(sizeInForm(page.body)).toBe("3");
    const [before, fromSizeCard] = page.body.split("Setlist size</h2>");
    const [sizeCard, inviteCard] = fromSizeCard.split("Invite link</h2>");
    expect(before).not.toContain(RANGE_ERROR);
    // Island props repeat the message in an attribute, so only the text proves that the owner sees it.
    // The plain form for a browser without JavaScript has its own copy.
    const [form, plainForm] = sizeCard.split("</astro-island>");
    expect(visibleText(form)).toContain(RANGE_ERROR);
    expect(visibleText(plainForm)).toContain(RANGE_ERROR);
    expect(inviteCard).not.toContain(RANGE_ERROR);
  });

  it("refuses a member and a stranger", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner, "Size HTTP Refused");
    const member = await joinAsMember(owner, bandId);
    const stranger = await signIn();

    for (const jar of [member, stranger]) {
      expectSizeError(await postSize(jar, bandId, "7"), bandId, OWNER_ONLY_ERROR);
    }

    expect((await request(stranger, `/bands/${bandId}`)).status).toBe(404);
    expect(sizeInForm(await bandPage(owner, bandId))).toBe("3");
  });

  it("hides the database message for a malformed band id", async () => {
    const jar = await signIn();
    expectSizeError(await postSize(jar, "not-a-band", "5"), "not-a-band", UNEXPECTED_ERROR);
  });

  it("sends a signed-out request to sign-in and saves nothing", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner, "Size HTTP Signed Out");

    const refused = await postSize(new Map<string, string>(), bandId, "5");
    expect(refused.status).toBe(302);
    expect(locationUrl(refused.location).pathname).toBe("/auth/signin");
    expect(sizeInForm(await bandPage(owner, bandId))).toBe("3");
  });
});
