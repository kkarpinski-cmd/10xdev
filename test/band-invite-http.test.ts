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
const REPLACE = { replace: "1" };
const TIMEOUT_MS = 30_000;

const createdEmails: string[] = [];
const createdBandIds: string[] = [];

type Jar = Map<string, string>;

afterEach(async () => {
  await removeRowsCreatedOverHttp(createdBandIds, createdEmails);
}, 20_000);

/** Local GoTrue can issue JWTs whose `iat` is ahead of Postgres clock by a tick. */
function waitForJwtClock(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 1_100));
}

async function signIn(): Promise<{ jar: Jar; email: string }> {
  const jar: Jar = new Map<string, string>();
  const email = `band-invite-http-${randomUUID()}@example.com`;
  await signInThroughApp(jar, email, PASSWORD, createdEmails);
  await waitForJwtClock();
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

/** Sends the "Create invite link" form, or the "New link" form with REPLACE. */
function postInvite(jar: Jar, bandId: string, form: Record<string, string> = {}) {
  return request(jar, `/api/bands/${bandId}/invite`, { method: "POST", form });
}

/** The link in the read-only field of the band page, or null when the page has no such field. */
async function shownInviteLink(jar: Jar, bandId: string): Promise<string | null> {
  const page = await request(jar, `/bands/${bandId}`);
  expect(page.status).toBe(200);
  return INVITE_FIELD.exec(page.body)?.[1] ?? null;
}

async function createInviteLink(jar: Jar, bandId: string, form: Record<string, string> = {}): Promise<string> {
  const posted = await postInvite(jar, bandId, form);
  expect(posted.status).toBe(302);
  const target = locationUrl(posted.location);
  // The fragment scrolls to the invite, which is at the bottom of the page.
  expect(target.pathname + target.search + target.hash).toBe(`/bands/${bandId}#invite-link-row`);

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

/** Path and query of a redirect that stays inside the app. */
function redirectTarget(response: { status: number; location: string }): string {
  expect(response.status).toBe(302);
  const target = locationUrl(response.location);
  expect(target.origin).toBe(new URL(BASE_URL).origin);
  return target.pathname + target.search;
}

/** Creates an account from this browser. The caller signs in with an explicit request. */
async function signUp(jar: Jar): Promise<string> {
  const email = `band-invite-http-${randomUUID()}@example.com`;
  const signedUp = await request(jar, "/api/auth/signup", {
    method: "POST",
    form: { name: "Test User", email, password: PASSWORD },
  });
  expect(redirectTarget(signedUp)).toBe("/auth/confirm-email");
  createdEmails.push(email);
  return email;
}

async function submitSignIn(jar: Jar, email: string, password = PASSWORD): Promise<string> {
  return redirectTarget(await request(jar, "/api/auth/signin", { method: "POST", form: { email, password } }));
}

/** A new browser without a session that has opened the invite and landed on sign-in. */
async function openInviteSignedOut(token: string): Promise<Jar> {
  const jar: Jar = new Map<string, string>();
  expect(redirectTarget(await request(jar, `/invite/${token}`))).toBe("/auth/signin");
  return jar;
}

function postJoin(jar: Jar, form: Record<string, string>) {
  return request(jar, "/api/invites/join", { method: "POST", form });
}

async function expectBandHidden(jar: Jar, bandId: string): Promise<void> {
  expect((await request(jar, `/bands/${bandId}`)).status).toBe(404);
}

async function expectBandRole(jar: Jar, bandId: string, role: "Owner" | "Member"): Promise<void> {
  const page = await request(jar, `/bands/${bandId}`);
  expect(page.status).toBe(200);
  expect(/>\s*(Owner|Member)\s*</.exec(page.body)?.[1]).toBe(role);
}

function expectOwnerOnlyRefusal(response: { status: number; location: string }, bandId: string): void {
  expect(response.status).toBe(302);
  const target = locationUrl(response.location);
  expect(target.pathname).toBe(`/bands/${bandId}`);
  expect(target.searchParams.get("error")).toBe(OWNER_ONLY_ERROR);
  expect(target.hash).toBe("#invite-link-row");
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
    expect((await request(owner.jar, `/bands/${bandId}`)).body).toContain("New link");

    const secondLink = await createInviteLink(owner.jar, bandId, REPLACE);
    expect(tokenFromLink(secondLink)).not.toBe(tokenFromLink(firstLink));
  });

  it("keeps a shared link when an outdated page sends the create form again", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner.jar, "Invite HTTP Create Twice");
    const link = await createInviteLink(owner.jar, bandId);

    expect(await createInviteLink(owner.jar, bandId)).toBe(link);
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
    expect(page.body).not.toContain("New link");

    expectOwnerOnlyRefusal(await postInvite(member.jar, bandId), bandId);
    expect(await shownInviteLink(owner.jar, bandId)).toBe(link);
  });

  it("keeps the link when a stranger tries to replace it", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner.jar, "Invite HTTP Stranger");
    const link = await createInviteLink(owner.jar, bandId);

    const stranger = await signIn();
    expectOwnerOnlyRefusal(await postInvite(stranger.jar, bandId), bandId);
    expectOwnerOnlyRefusal(await postInvite(stranger.jar, bandId, REPLACE), bandId);

    const strangerPage = await request(stranger.jar, `/bands/${bandId}`);
    expect(strangerPage.status).toBe(404);
    expect(strangerPage.body).not.toContain(tokenFromLink(link));
    expect(await shownInviteLink(owner.jar, bandId)).toBe(link);
  });

  it("sends a signed-out request to sign-in and keeps the link", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner.jar, "Invite HTTP Signed Out");
    const link = await createInviteLink(owner.jar, bandId);

    const refused = await postInvite(new Map<string, string>(), bandId, REPLACE);
    expect(refused.status).toBe(302);
    expect(locationUrl(refused.location).pathname).toBe("/auth/signin");
    expect(await shownInviteLink(owner.jar, bandId)).toBe(link);
  });
});

describe("return to the invite after sign-in", { timeout: TIMEOUT_MS }, () => {
  it("brings a signed-out visitor back to the invite page", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner.jar, "Invite HTTP Return");
    const token = tokenFromLink(await createInviteLink(owner.jar, bandId));
    const email = await signUp(new Map<string, string>());

    const visitor = await openInviteSignedOut(token);
    expect(await submitSignIn(visitor, email)).toBe(`/invite/${token}`);

    await waitForJwtClock();
    const page = await request(visitor, `/invite/${token}`);
    expect(page.status).toBe(200);
    expect(page.body).toContain("Invite HTTP Return");
    expect(page.body).toContain("Join band");
  });

  // The cases below stop at the redirect, so a token without a band is enough.

  it("brings a visitor back when they start with sign-up", async () => {
    const token = randomUUID();
    const visitor = await openInviteSignedOut(token);
    const email = await signUp(visitor);
    expect(await submitSignIn(visitor, email)).toBe(`/invite/${token}`);
  });

  it("keeps the invite after a failed sign-in", async () => {
    const token = randomUUID();
    const email = await signUp(new Map<string, string>());
    const visitor = await openInviteSignedOut(token);

    expect(await submitSignIn(visitor, email, "wrong")).toMatch(/^\/auth\/signin\?error=/);
    expect(await submitSignIn(visitor, email)).toBe(`/invite/${token}`);
  });

  it("uses the invite once, so the next sign-in goes home", async () => {
    const token = randomUUID();
    const email = await signUp(new Map<string, string>());
    const visitor = await openInviteSignedOut(token);
    expect(await submitSignIn(visitor, email)).toBe(`/invite/${token}`);
    expect([...visitor.values()]).not.toContain(token);

    expect(redirectTarget(await request(visitor, "/api/auth/signout", { method: "POST" }))).toBe("/auth/signin");
    expect(await submitSignIn(visitor, email)).toBe("/dashboard");
  });

  it("ignores and removes an invalid remembered value", async () => {
    const token = randomUUID();
    const email = await signUp(new Map<string, string>());
    const visitor = await openInviteSignedOut(token);
    const cookieName = [...visitor].find(([, value]) => value === token)?.[0];
    if (cookieName === undefined) {
      throw new Error("invite cookie is required");
    }
    visitor.set(cookieName, "//evil.example");

    expect(await submitSignIn(visitor, email)).toBe("/dashboard");
    expect(visitor.has(cookieName)).toBe(false);
  });
});

describe("join band http", { timeout: TIMEOUT_MS }, () => {
  it("joins only after the confirmation, not when the invite is opened", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner.jar, "Invite HTTP Join");
    const token = tokenFromLink(await createInviteLink(owner.jar, bandId));
    const visitor = await signIn();

    const invite = await request(visitor.jar, `/invite/${token}`);
    expect(invite.status).toBe(200);
    expect(invite.body).toContain("Invite HTTP Join");
    await expectBandHidden(visitor.jar, bandId);

    expect(redirectTarget(await postJoin(visitor.jar, { token }))).toBe(`/bands/${bandId}`);
    await expectBandRole(visitor.jar, bandId, "Member");
  });

  it("keeps the role when a member or the owner joins again", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner.jar, "Invite HTTP Again");
    const token = tokenFromLink(await createInviteLink(owner.jar, bandId));
    const visitor = await signIn();

    expect(redirectTarget(await postJoin(visitor.jar, { token }))).toBe(`/bands/${bandId}`);
    expect(redirectTarget(await postJoin(visitor.jar, { token }))).toBe(`/bands/${bandId}`);
    await expectBandRole(visitor.jar, bandId, "Member");

    expect(redirectTarget(await postJoin(owner.jar, { token }))).toBe(`/bands/${bandId}`);
    await expectBandRole(owner.jar, bandId, "Owner");
  });

  it("answers rotated, unknown and malformed tokens with the same 404 and joins nothing", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner.jar, "Invite HTTP Dead Link");
    const rotatedToken = tokenFromLink(await createInviteLink(owner.jar, bandId));
    await createInviteLink(owner.jar, bandId, REPLACE);
    const visitor = await signIn();

    for (const token of [rotatedToken, randomUUID(), "not-a-token"]) {
      const page = await request(visitor.jar, `/invite/${token}`);
      expect(page.status).toBe(404);
      expect(page.body).toContain("Invite not found");
      expect(page.body).not.toContain("Invite HTTP Dead Link");

      expect(redirectTarget(await postJoin(visitor.jar, { token }))).toBe(`/invite/${token}`);
    }

    // No usable path segment: the redirect must still end on the 404 page.
    const formsWithoutToken: Record<string, string>[] = [{}, { token: "" }, { token: ".." }];
    for (const form of formsWithoutToken) {
      const page = await request(visitor.jar, redirectTarget(await postJoin(visitor.jar, form)));
      expect(page.status).toBe(404);
      expect(page.body).toContain("Invite not found");
    }

    await expectBandHidden(visitor.jar, bandId);
    const dashboard = await request(visitor.jar, "/dashboard");
    expect(dashboard.status).toBe(200);
    expect(dashboard.body).toContain("Create your first band");
  });

  it("sends a signed-out join to sign-in, keeps the invite, and joins nothing", async () => {
    const owner = await signIn();
    const bandId = await createBandOverHttp(owner.jar, "Invite HTTP Signed Out Join");
    const token = tokenFromLink(await createInviteLink(owner.jar, bandId));
    const email = await signUp(new Map<string, string>());

    // The session ended while the invite was open, so nothing has remembered the invite yet.
    const visitor: Jar = new Map<string, string>();
    expect(redirectTarget(await postJoin(visitor, { token }))).toBe("/auth/signin");

    expect(await submitSignIn(visitor, email)).toBe(`/invite/${token}`);
    await waitForJwtClock();
    await expectBandHidden(visitor, bandId);
  });
});
