import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { listMyBands } from "@/lib/services/bands";

function requiredEnv(name: "SUPABASE_URL" | "SUPABASE_KEY"): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

/** Anon-key client without a session. */
export function signedOutClient() {
  return createClient(requiredEnv("SUPABASE_URL"), requiredEnv("SUPABASE_KEY"), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export async function signInFreshUser(
  emailPrefix: string,
  password: string,
  createdUserIds: string[],
): Promise<Parameters<typeof listMyBands>[0]> {
  const client = signedOutClient();
  const email = `${emailPrefix}${randomUUID()}@example.com`;

  const signedUp = await client.auth.signUp({ email, password });
  if (signedUp.error) {
    throw new Error(signedUp.error.message);
  }
  const signedUpUserId = signedUp.data.user?.id;
  if (signedUpUserId) {
    createdUserIds.push(signedUpUserId);
  }

  const signedIn = await client.auth.signInWithPassword({ email, password });
  if (signedIn.error) {
    throw new Error(signedIn.error.message);
  }
  // Local GoTrue can issue JWTs whose `iat` is ahead of Postgres clock by a tick.
  await new Promise((resolve) => setTimeout(resolve, 1_100));
  const signedInUserId = signedIn.data.user.id;
  if (signedInUserId && signedInUserId !== signedUpUserId) {
    createdUserIds.push(signedInUserId);
  }
  if (!signedUpUserId && !signedInUserId) {
    throw new Error("Signed-up user id is required");
  }

  return client;
}
