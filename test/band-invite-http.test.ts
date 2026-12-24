// Cookie requests against a preview that is already running (`npm run preview`).
// `npm test` leaves this file out. Run it with: npm run test:http

import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { joinBandByInvite } from "@/lib/services/invites";
import {
  BASE_URL,
  bandIdFromLocation,
  locationUrl,
  removeRowsCreatedOverHttp,
  request,
  signInThroughApp,
} from "./helpers/http-session";
import { withJwtSkewRetry } from "./helpers/jwt-skew-retry";
import { signedOutClient } from "./helpers/sign-in";

const PASSWORD = "Band-Invite-Http-Passw0rd!";
const OWNER_ONLY_ERROR = "Only the owner can manage the invite";
const INVITE_FIELD = /value="([^"]*\/invite\/[^"]*)"/;
const INVITE_PATH = /^\/invite\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const TIMEOUT_MS = 30_000;

const createdEmails: string[] = [];
const createdBandIds: string[] = [];

type Jar = Map<string, string>;

afterEach(async () => {
  await removeRowsCreatedOverHttp(createdBandIds, createdEmails);
}, 20_000);

async function signIn(): Promise<{ jar: Jar; email: string }> {
  const jar: Jar = new Map<string, string>();
  const email = `band-invite-http-${randomUUID()}@example.com`;
  await signInThroughApp(jar, email, PASSWORD, createdEmails);
  // Local GoTrue can issue JWTs whose `iat` is ahead of Postgres clock by a tick.
  await new Promise((resolve) => setTimeout(resolve, 1_100));
  return { jar, email };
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

function postInvite(jar: Jar, bandId: string) {
  return request(jar, `/api/bands/${bandId}/invite`, { method: "POST", form: {} });
}

/** The link in the read-only field of the band page, or null when the page has no such field. */
async function shownInviteLink(jar: Jar, bandId: string): Promise<string | null> {
  const page = await request(jar, `/bands/${bandId}`);
  expect(page.status).toBe(200);
  return INVITE_FIELD.exec(page.body)?.[1] ?? null;
}

async function createInviteLink(jar: Jar, bandId: string): Promise<string> {
  const posted = await postInvite(jar, bandId);
  expect(posted.status).toBe(302);
  const target = locationUrl(posted.location);
  expect(target.pathname + target.search).toBe(`/bands/${bandId}`);

  const link = await shownInviteLink(jar, bandId);
  if (link === null) {
    throw new Error("invite link is required");
  }
  return link;
}

function tokenFromLink(link: string): string {
  const match = INVITE_PATH.exec(new URL(link).pathname);
  if (!match) {
    throw new Error("invite token is required");
  }
  return match[1];
}

function expectOwnerOnlyRefusal(response: { status: number; location: string }, bandId: string): void {
  expect(response.status).toBe(302);
  const target = locationUrl(response.location);
  expect(target.pathname).toBe(`/bands/${bandId}`);
  expect(target.searchParams.get("error")).toBe(OWNER_ONLY_ERROR);
}

describe("band invite http", { timeout: TIMEOUT_MS }, () => {
  it("lets the owner create the link, see it on the band page, and replace it", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner.jar, "Invite HTTP Owner");

    const before = await request(owner.jar, `/bands/${bandId}`);
    expect(before.status).toBe(200);
    expect(before.body).toContain("Create invite link");
    expect(before.body).not.toContain("/invite/");

    const firstLink = await createInviteLink(owner.jar, bandId);
    expect(new URL(firstLink).origin).toBe(new URL(BASE_URL).origin);
    expect(tokenFromLink(firstLink)).not.toBe("");

    const secondLink = await createInviteLink(owner.jar, bandId);
    expect(tokenFromLink(secondLink)).not.toBe(tokenFromLink(firstLink));
  });

  it("shows a member the band page without the link and refuses their rotation", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner.jar, "Invite HTTP Member");
    const link = await createInviteLink(owner.jar, bandId);
    const token = tokenFromLink(link);

    const member = await signIn();
    const memberClient = signedOutClient();
    const signedIn = await memberClient.auth.signInWithPassword({ email: member.email, password: PASSWORD });
    if (signedIn.error) {
      throw new Error(signedIn.error.message);
    }
    expect(await withJwtSkewRetry(() => joinBandByInvite(memberClient, token))).toBe(bandId);

    const page = await request(member.jar, `/bands/${bandId}`);
    expect(page.status).toBe(200);
    expect(page.body).toContain("Invite HTTP Member");
    expect(page.body).not.toContain(token);
    expect(page.body).not.toContain("Create invite link");
    expect(page.body).not.toContain("Generate new link");

    expectOwnerOnlyRefusal(await postInvite(member.jar, bandId), bandId);
    expect(await shownInviteLink(owner.jar, bandId)).toBe(link);
  });

  it("keeps the link when a stranger tries to replace it", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner.jar, "Invite HTTP Stranger");
    const link = await createInviteLink(owner.jar, bandId);

    const stranger = await signIn();
    expectOwnerOnlyRefusal(await postInvite(stranger.jar, bandId), bandId);

    const strangerPage = await request(stranger.jar, `/bands/${bandId}`);
    expect(strangerPage.status).toBe(404);
    expect(strangerPage.body).not.toContain(tokenFromLink(link));
    expect(await shownInviteLink(owner.jar, bandId)).toBe(link);
  });

  it("sends a signed-out request to sign-in and keeps the link", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner.jar, "Invite HTTP Signed Out");
    const link = await createInviteLink(owner.jar, bandId);

    const refused = await postInvite(new Map<string, string>(), bandId);
    expect(refused.status).toBe(302);
    expect(locationUrl(refused.location).pathname).toBe("/auth/signin");
    expect(await shownInviteLink(owner.jar, bandId)).toBe(link);
  });
});
