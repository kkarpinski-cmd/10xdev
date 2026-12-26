// Cookie requests against a preview that is already running (`npm run preview`).
// `npm test` leaves this file out. Run it with: npm run test:http

import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { NAME_ERROR } from "@/lib/services/profiles";
import { BASE_URL, locationUrl, removeRowsCreatedOverHttp, request } from "./helpers/http-session";
import { signedOutClient } from "./helpers/sign-in";

const PASSWORD = "Account-Name-Http-Passw0rd!";
const TIMEOUT_MS = 30_000;

const createdEmails: string[] = [];

type Jar = Map<string, string>;

afterEach(async () => {
  await removeRowsCreatedOverHttp([], createdEmails);
}, 20_000);

function redirectTarget(response: { status: number; location: string }): string {
  expect(response.status).toBe(302);
  const target = locationUrl(response.location);
  expect(target.origin).toBe(new URL(BASE_URL).origin);
  return target.pathname + target.search;
}

async function signIn(email: string): Promise<Jar> {
  const jar: Jar = new Map<string, string>();
  const form = { email, password: PASSWORD };
  expect(redirectTarget(await request(jar, "/api/auth/signin", { method: "POST", form }))).toBe("/dashboard");
  // Local GoTrue can issue JWTs whose `iat` is ahead of Postgres clock by a tick.
  await new Promise((resolve) => setTimeout(resolve, 1_100));
  return jar;
}

/** An account like those created before names existed. */
async function signInWithoutName(): Promise<Jar> {
  const email = `account-name-http-${randomUUID()}@example.com`;
  const { error } = await signedOutClient().auth.signUp({ email, password: PASSWORD });
  expect(error).toBeNull();
  createdEmails.push(email);
  return signIn(email);
}

function postName(jar: Jar, form: Record<string, string>) {
  return request(jar, "/api/account/name", { method: "POST", form });
}

function namePage(next: string, error?: string): string {
  return `/account/name?${new URLSearchParams({ next, ...(error ? { error } : {}) }).toString()}`;
}

describe("account name http", { timeout: TIMEOUT_MS }, () => {
  it("asks an account without a name once and leads back to the opened page", async () => {
    const jar = await signInWithoutName();
    const invite = `/invite/${randomUUID()}`;

    expect(redirectTarget(await request(jar, "/dashboard"))).toBe(namePage("/dashboard"));
    expect(redirectTarget(await request(jar, `/bands/${randomUUID()}`))).toContain("/account/name");
    expect(redirectTarget(await request(jar, invite))).toBe(namePage(invite));
    expect((await request(jar, namePage(invite))).status).toBe(200);

    expect(redirectTarget(await postName(jar, { name: "a".repeat(41), next: invite }))).toBe(
      namePage(invite, NAME_ERROR),
    );
    expect(redirectTarget(await request(jar, "/dashboard"))).toBe(namePage("/dashboard"));

    expect(redirectTarget(await postName(jar, { name: "Anna", next: invite }))).toBe(invite);
    expect((await request(jar, "/dashboard")).status).toBe(200);
    expect(redirectTarget(await request(jar, namePage(invite)))).toBe(invite);
  });

  it("never leads outside the app", async () => {
    const jar = await signInWithoutName();
    for (const next of ["https://evil.example/bands", "//evil.example/bands", "/\\evil.example/bands", "/api/x", ""]) {
      expect(redirectTarget(await postName(jar, { name: "Anna", next }))).toBe("/dashboard");
      expect(redirectTarget(await request(jar, namePage(next)))).toBe("/dashboard");
    }
  });

  it("stores the name from sign-up and refuses a sign-up without one", async () => {
    const jar: Jar = new Map<string, string>();
    const email = `account-name-http-${randomUUID()}@example.com`;
    const signUp = (form: Record<string, string>) =>
      request(jar, "/api/auth/signup", { method: "POST", form: { email, password: PASSWORD, ...form } });

    const refused: Record<string, string>[] = [{}, { name: " " }, { name: "\u200B" }, { name: "a".repeat(41) }];
    for (const form of refused) {
      const target = locationUrl((await signUp(form)).location);
      expect(target.pathname).toBe("/auth/signup");
      expect(target.searchParams.get("error")).toBe(NAME_ERROR);
    }

    // The same email still works, so the refusals above created no account.
    expect(redirectTarget(await signUp({ name: "Anna" }))).toBe("/auth/confirm-email");
    createdEmails.push(email);
    expect((await request(await signIn(email), "/dashboard")).status).toBe(200);
  });

  it("sends a signed-out person to sign-in", async () => {
    const jar: Jar = new Map<string, string>();
    expect(redirectTarget(await request(jar, "/account/name"))).toBe("/auth/signin");
    expect(redirectTarget(await postName(jar, { name: "Anna", next: "/dashboard" }))).toBe("/auth/signin");
  });

  it("keeps the invite when the session ends on the name page", async () => {
    const token = randomUUID();
    const next = `/invite/${token}`;
    const [opened, posted]: Jar[] = [new Map<string, string>(), new Map<string, string>()];
    await request(opened, namePage(next));
    await postName(posted, { name: "Anna", next });
    for (const jar of [opened, posted]) {
      expect(jar.get("band-invite")).toBe(token);
    }
  });
});
