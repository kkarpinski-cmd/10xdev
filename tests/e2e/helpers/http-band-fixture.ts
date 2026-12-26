import { randomUUID } from "node:crypto";

const PASSWORD = "E2E-Foreign-Passw0rd!";
const BAND_PATH = /^\/bands\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

function baseURL(): string {
  return process.env.PLAYWRIGHT_TEST_BASE_URL ?? `http://localhost:${process.env.E2E_PORT ?? 4321}`;
}

function cookieHeader(jar: Map<string, string>): string {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

function storeCookies(jar: Map<string, string>, response: Response): void {
  for (const raw of response.headers.getSetCookie()) {
    const [pair, ...attrs] = raw.split(";");
    const [name, ...rest] = pair.split("=");
    const expired = attrs.some((attr) => /max-age=0/i.test(attr.trim()));
    if (expired) {
      jar.delete(name.trim());
    } else {
      jar.set(name.trim(), rest.join("="));
    }
  }
}

async function request(
  jar: Map<string, string>,
  path: string,
  options: { method?: string; form?: Record<string, string> } = {},
): Promise<{ status: number; location: string }> {
  const origin = baseURL();
  const form = options.form;
  const headers: Record<string, string> = {
    Cookie: cookieHeader(jar),
    Origin: origin,
  };
  if (form) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }
  const response = await fetch(origin + path, {
    method: options.method ?? "GET",
    redirect: "manual",
    headers,
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  storeCookies(jar, response);
  return { status: response.status, location: response.headers.get("location") ?? "" };
}

function bandIdFromLocation(location: string): string | null {
  if (location === "") {
    return null;
  }
  const match = BAND_PATH.exec(new URL(location, baseURL()).pathname);
  return match?.[1] ?? null;
}

export interface ForeignBandFixture {
  bandId: string;
  bandName: string;
  ownerEmail: string;
}

/** Another user's band, created through the app HTTP API (isolated cookie jar). */
export async function createForeignBandFixture(): Promise<ForeignBandFixture> {
  const jar = new Map<string, string>();
  const ownerEmail = `e2e-foreign-${randomUUID()}@example.com`;
  const bandName = `E2E Foreign ${randomUUID().slice(0, 8)}`;

  const signedUp = await request(jar, "/api/auth/signup", {
    method: "POST",
    form: { name: "E2E Foreign", email: ownerEmail, password: PASSWORD },
  });
  if (signedUp.status !== 302) {
    throw new Error(`signup failed: ${signedUp.status}`);
  }

  const signedIn = await request(jar, "/api/auth/signin", {
    method: "POST",
    form: { email: ownerEmail, password: PASSWORD },
  });
  if (signedIn.status !== 302) {
    throw new Error(`signin failed: ${signedIn.status}`);
  }

  const created = await request(jar, "/api/bands", { method: "POST", form: { name: bandName } });
  if (created.status !== 302) {
    throw new Error(`create band failed: ${created.status}`);
  }
  const bandId = bandIdFromLocation(created.location);
  if (!bandId) {
    throw new Error("band id is required");
  }

  return { bandId, bandName, ownerEmail };
}
