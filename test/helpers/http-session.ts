// Cookie sessions against a preview that is already running. BASE_URL overrides the default port.

import { createClient } from "@supabase/supabase-js";
import { expect } from "vitest";
import { requireLocalSupabaseUrl } from "./local-supabase-url";
import { removeRowsThisRunCreated } from "./remove-created-rows";

// Vitest sets BASE_URL to Vite's base path ("/") when the shell does not provide one.
const configuredBaseUrl = process.env.BASE_URL;
export const BASE_URL = configuredBaseUrl?.startsWith("http") ? configuredBaseUrl : "http://localhost:4321";
const BAND_PATH = /^\/bands\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

function requiredEnv(name: "SUPABASE_URL" | "SUPABASE_SERVICE_ROLE_KEY"): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

function cookieHeader(jar: Map<string, string>): string {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

function storeCookies(jar: Map<string, string>, response: Response): void {
  for (const raw of response.headers.getSetCookie()) {
    const [pair, ...attrs] = raw.split(";");
    const [name, ...rest] = pair.split("=");
    // Supabase deletes cookies with Max-Age=0, Astro with a past Expires date.
    const expired = attrs.some((attr) => {
      const expires = /^expires=(.+)$/i.exec(attr.trim());
      return /max-age=0/i.test(attr.trim()) || (expires !== null && Date.parse(expires[1]) <= Date.now());
    });
    if (expired) {
      jar.delete(name.trim());
    } else {
      jar.set(name.trim(), rest.join("="));
    }
  }
}

export async function request(
  jar: Map<string, string>,
  path: string,
  options: { method?: string; form?: Record<string, string> } = {},
): Promise<{ status: number; location: string; cacheControl: string; body: string }> {
  const form = options.form;
  const headers: Record<string, string> = {
    Cookie: cookieHeader(jar),
    Origin: BASE_URL,
  };
  if (form) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }
  const response = await fetch(BASE_URL + path, {
    method: options.method ?? "GET",
    redirect: "manual",
    headers,
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  storeCookies(jar, response);
  return {
    status: response.status,
    location: response.headers.get("location") ?? "",
    cacheControl: response.headers.get("cache-control") ?? "",
    body: await response.text(),
  };
}

export function locationUrl(location: string): URL {
  if (location === "") {
    throw new Error("location header is required");
  }
  return new URL(location, BASE_URL);
}

export function bandIdFromLocation(location: string): string | null {
  if (location === "") {
    return null;
  }
  const match = BAND_PATH.exec(locationUrl(location).pathname);
  if (!match) {
    return null;
  }
  return match[1];
}

async function userIdsForEmails(url: string, emails: readonly string[]): Promise<string[]> {
  if (emails.length === 0) {
    return [];
  }
  const admin = createClient(url, requiredEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const wanted = new Set(emails);
  const ids: string[] = [];
  const perPage = 200;
  for (let page = 1; page <= 50 && wanted.size > 0; page += 1) {
    const listed = await admin.auth.admin.listUsers({ page, perPage });
    if (listed.error) {
      throw new Error(listed.error.message);
    }
    for (const user of listed.data.users) {
      if (user.email !== undefined && wanted.has(user.email)) {
        ids.push(user.id);
        wanted.delete(user.email);
      }
    }
    if (listed.data.users.length < perPage) {
      break;
    }
  }
  if (wanted.size > 0) {
    throw new Error("Signed-up user id is required");
  }
  return ids;
}

export async function signInThroughApp(
  jar: Map<string, string>,
  email: string,
  password: string,
  createdEmails: string[],
  name = "Test User",
): Promise<void> {
  const signedUp = await request(jar, "/api/auth/signup", {
    method: "POST",
    form: { name, email, password },
  });
  if (
    signedUp.status === 302 &&
    signedUp.location !== "" &&
    locationUrl(signedUp.location).pathname === "/auth/confirm-email"
  ) {
    createdEmails.push(email);
  }
  expect(signedUp.status).toBe(302);
  expect(locationUrl(signedUp.location).pathname).toBe("/auth/confirm-email");

  const signedIn = await request(jar, "/api/auth/signin", {
    method: "POST",
    form: { email, password },
  });
  expect(signedIn.status).toBe(302);
  expect(locationUrl(signedIn.location).pathname).toBe("/dashboard");
}

/** Empties both lists, then deletes the bands and the users behind the emails. */
export async function removeRowsCreatedOverHttp(createdBandIds: string[], createdEmails: string[]): Promise<void> {
  const bandIds = createdBandIds.splice(0);
  const emails = createdEmails.splice(0);
  const url = requireLocalSupabaseUrl();
  const userIds = await userIdsForEmails(url, emails);
  await removeRowsThisRunCreated({ bandIds, userIds });
}
