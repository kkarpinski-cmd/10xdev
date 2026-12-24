// Cookie requests against a preview that is already running (`npm run preview`).
// `npm test` leaves this file out. Run it with: npm run test:http
// When preview is not on port 4321: BASE_URL=http://localhost:4322 npm run test:http

import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  bandIdFromLocation,
  locationUrl,
  removeRowsCreatedOverHttp,
  request,
  signInThroughApp,
} from "./helpers/http-session";

const PASSWORD = "Band-Http-Passw0rd!";
const NAME_LENGTH_ERROR = "Band name must be 1\u201380 characters";

const createdEmails: string[] = [];
const createdBandIds: string[] = [];

afterEach(async () => {
  await removeRowsCreatedOverHttp(createdBandIds, createdEmails);
}, 20_000);

describe("band http", () => {
  it("maps another user's band to 404 and a rejected name to the dashboard error", async () => {
    const jarA = new Map<string, string>();
    const jarB = new Map<string, string>();

    await signInThroughApp(jarA, `band-http-${randomUUID()}@example.com`, PASSWORD, createdEmails);
    await signInThroughApp(jarB, `band-http-${randomUUID()}@example.com`, PASSWORD, createdEmails);

    const created = await request(jarA, "/api/bands", { method: "POST", form: { name: "HTTP A" } });
    const createdId = bandIdFromLocation(created.location);
    if (createdId) {
      createdBandIds.push(createdId);
    }
    expect(created.status).toBe(302);
    if (!createdId) {
      throw new Error("band id is required");
    }

    const hidden = await request(jarB, `/bands/${createdId}`);
    expect(hidden.status).toBe(404);

    const rejected = await request(jarB, "/api/bands", {
      method: "POST",
      form: { name: "a".repeat(81) },
    });
    const rejectedId = bandIdFromLocation(rejected.location);
    if (rejectedId) {
      createdBandIds.push(rejectedId);
    }
    expect(rejected.status).toBe(302);
    const rejectedUrl = locationUrl(rejected.location);
    expect(rejectedUrl.pathname).toBe("/dashboard");
    const error = rejectedUrl.searchParams.get("error");
    if (error === null) {
      throw new Error("error query is required");
    }
    expect(error).toContain(NAME_LENGTH_ERROR);
  }, 20_000);
});
